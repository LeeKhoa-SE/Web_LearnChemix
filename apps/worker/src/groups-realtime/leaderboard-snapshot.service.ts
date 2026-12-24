import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { getVietnamIsoWeekInfo } from "@learnchemix/shared-validation";
import { Queue, Worker } from "bullmq";
import { Pool } from "pg";
import { WorkerEnvService, buildBullConnectionOptions } from "../config/env";

const SNAPSHOT_QUEUE = "leaderboard-snapshots";
const SNAPSHOT_JOB = "capture-weekly-leaderboard-snapshots";

/**
 * BullMQ Worker định kỳ chốt `leaderboard_snapshots` idempotent theo tuần/tháng giờ Việt Nam
 * cho bảng xếp hạng toàn server (`GLOBAL`) và từng nhóm (`GROUP`) (`lc-xp-leaderboard`).
 */
@Injectable()
export class LeaderboardSnapshotService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(LeaderboardSnapshotService.name);
  private pool: Pool | null = null;
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(private readonly env: WorkerEnvService) {}

  async onModuleInit(): Promise<void> {
    this.pool = new Pool({
      connectionString: this.env.databaseUrl,
      max: 5,
      connectionTimeoutMillis: 5000,
    });

    if (this.env.nodeEnv === "test") {
      return;
    }

    const connection = buildBullConnectionOptions(this.env.redisUrl);
    this.queue = new Queue(SNAPSHOT_QUEUE, { connection });
    this.worker = new Worker(
      SNAPSHOT_QUEUE,
      async () => {
        const count = await this.captureCurrentWeekSnapshotsOnce();
        this.logger.log(`Đã chốt idempotent ${count} bản ghi leaderboard_snapshots.`);
        return { capturedRows: count };
      },
      { connection },
    );

    await this.queue.upsertJobScheduler(
      "capture-leaderboard-snapshots-hourly",
      { every: 60 * 60_000 },
      { name: SNAPSHOT_JOB },
    );
  }

  async captureCurrentWeekSnapshotsOnce(now: Date = new Date()): Promise<number> {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }

    const { periodKey, weekStartUtc, weekEndUtc } = getVietnamIsoWeekInfo(now);

    // 1. GLOBAL top 50 tuần hiện tại (idempotent ON CONFLICT theo uq_leaderboard_snapshots_scope_period_user)
    const globalRes = await this.pool.query(
      `WITH ranked AS (
         SELECT
           t.user_id,
           SUM(t.xp_delta)::int AS xp_score,
           ROW_NUMBER() OVER (ORDER BY SUM(t.xp_delta) DESC, MAX(t.created_at) ASC)::int AS rank_position
         FROM xp_transactions t
         INNER JOIN users u ON u.id = t.user_id
         LEFT JOIN user_preferences p ON p.user_id = u.id
         WHERE t.created_at >= $1
           AND t.created_at < $2
           AND u.status = 'ACTIVE'
           AND u.terms_accepted_at IS NOT NULL
           AND COALESCE(p.show_on_global_leaderboard, true) = true
         GROUP BY t.user_id
         HAVING SUM(t.xp_delta) > 0
         LIMIT 50
       )
       INSERT INTO leaderboard_snapshots (id, scope, scope_ref_id, period_key, user_id, rank_position, xp_score, captured_at)
       SELECT gen_random_uuid(), 'GLOBAL'::"LeaderboardScope", NULL, $3, user_id, rank_position, xp_score, NOW()
       FROM ranked
       ON CONFLICT (scope, scope_ref_id, period_key, user_id)
       DO UPDATE SET
         rank_position = EXCLUDED.rank_position,
         xp_score = EXCLUDED.xp_score,
         captured_at = NOW()`,
      [weekStartUtc, weekEndUtc, periodKey],
    );

    // 2. GROUP top 30 mỗi nhóm đang hoạt động
    const groupRes = await this.pool.query(
      `WITH ranked AS (
         SELECT
           gm.group_id,
           gm.user_id,
           gm.group_xp AS xp_score,
           ROW_NUMBER() OVER (PARTITION BY gm.group_id ORDER BY gm.group_xp DESC, gm.joined_at ASC)::int AS rank_position
         FROM group_members gm
         INNER JOIN study_groups sg ON sg.id = gm.group_id
         INNER JOIN users u ON u.id = gm.user_id
         WHERE sg.status = 'ACTIVE'
           AND gm.membership_status = 'ACTIVE'
           AND gm.left_at IS NULL
           AND gm.group_xp > 0
           AND u.status = 'ACTIVE'
       )
       INSERT INTO leaderboard_snapshots (id, scope, scope_ref_id, period_key, user_id, rank_position, xp_score, captured_at)
       SELECT gen_random_uuid(), 'GROUP'::"LeaderboardScope", group_id, $1, user_id, rank_position, xp_score, NOW()
       FROM ranked
       WHERE rank_position <= 30
       ON CONFLICT (scope, scope_ref_id, period_key, user_id)
       DO UPDATE SET
         rank_position = EXCLUDED.rank_position,
         xp_score = EXCLUDED.xp_score,
         captured_at = NOW()`,
      [periodKey],
    );

    return (globalRes.rowCount ?? 0) + (groupRes.rowCount ?? 0);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

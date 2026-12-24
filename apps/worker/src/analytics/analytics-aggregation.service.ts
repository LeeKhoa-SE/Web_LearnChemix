import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import {
  getVietnamDateKey,
  getVietnamYesterdayDateKey,
} from "@learnchemix/shared-validation";
import { Queue, Worker } from "bullmq";
import { Pool } from "pg";
import { WorkerEnvService, buildBullConnectionOptions } from "../config/env";

const ANALYTICS_QUEUE = "analytics-aggregation";
const ANALYTICS_JOB = "aggregate-daily-analytics-summary";

/**
 * BullMQ Worker định kỳ (lc-admin-ops, QD-23):
 * Tổng hợp idempotent bảng `analytics_daily_summary` theo ngày giờ Việt Nam (`Asia/Ho_Chi_Minh`)
 * để trang `/admin/analytics` (`W09`) đọc nhanh mà không quét bảng lớn.
 * Tách bạch `subscription_revenue_vnd` (thực thu SUCCEEDED) và `ad_revenue_vnd` (ước tính).
 */
@Injectable()
export class AnalyticsAggregationService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AnalyticsAggregationService.name);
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
    this.queue = new Queue(ANALYTICS_QUEUE, { connection });
    this.worker = new Worker(
      ANALYTICS_QUEUE,
      async () => {
        const todayKey = getVietnamDateKey();
        const yesterdayKey = getVietnamYesterdayDateKey();
        await this.aggregateDateOnce(yesterdayKey);
        await this.aggregateDateOnce(todayKey);
        this.logger.log(
          `Đã tổng hợp idempotent analytics_daily_summary cho ${yesterdayKey} và ${todayKey}.`,
        );
        return { dates: [yesterdayKey, todayKey] };
      },
      { connection },
    );

    await this.queue.upsertJobScheduler(
      "aggregate-daily-analytics-every-15m",
      { every: 15 * 60_000 },
      { name: ANALYTICS_JOB },
    );
  }

  async aggregateDateOnce(dateKey: string): Promise<{
    metricDate: string;
    activeUsersCount: number;
    subscriptionRevenueVnd: number;
    adRevenueVnd: number;
  }> {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }

    const dayStartUtc = new Date(`${dateKey}T00:00:00.000+07:00`);
    const dayEndUtc = new Date(dayStartUtc.getTime() + 86_400_000);

    const res = await this.pool.query<{
      active_users_count: number;
      subscription_revenue_vnd: number;
      ad_revenue_vnd: number;
    }>(
      `WITH
        active_u AS (
          SELECT COUNT(DISTINCT user_id)::int AS cnt FROM (
            SELECT user_id FROM xp_transactions WHERE created_at >= $2 AND created_at < $3
            UNION
            SELECT user_id FROM game_sessions WHERE started_at >= $2 AND started_at < $3
            UNION
            SELECT user_id FROM quiz_attempts WHERE started_at >= $2 AND started_at < $3
          ) u
        ),
        new_u AS (
          SELECT COUNT(*)::int AS cnt FROM users WHERE created_at >= $2 AND created_at < $3
        ),
        lessons_c AS (
          SELECT COUNT(*)::int AS cnt FROM user_lesson_progress WHERE completed_at >= $2 AND completed_at < $3
        ),
        games_c AS (
          SELECT
            COUNT(*)::int AS cnt,
            COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - started_at)) / 60.0)::numeric, 2), 0)::numeric(6,2) AS avg_min
          FROM game_sessions
          WHERE status = 'COMPLETED' AND completed_at >= $2 AND completed_at < $3
        ),
        ai_c AS (
          SELECT COALESCE(SUM(request_count), 0)::int AS cnt FROM ai_usage_quotas WHERE usage_date = $1::date
        ),
        sub_rev AS (
          SELECT COALESCE(SUM(amount_vnd), 0)::int AS rev
          FROM payment_transactions
          WHERE status = 'SUCCEEDED' AND paid_at >= $2 AND paid_at < $3
        ),
        ad_rev AS (
          SELECT COALESCE(SUM(estimated_revenue_vnd), 0)::int AS rev
          FROM revenue_daily_metrics
          WHERE metric_date = $1::date
        )
      INSERT INTO analytics_daily_summary (
        metric_date,
        active_users_count,
        new_users_count,
        lessons_completed_count,
        games_completed_count,
        avg_session_minutes,
        ai_requests_count,
        subscription_revenue_vnd,
        ad_revenue_vnd,
        computed_at
      )
      SELECT
        $1::date,
        active_u.cnt,
        new_u.cnt,
        lessons_c.cnt,
        games_c.cnt,
        games_c.avg_min,
        ai_c.cnt,
        sub_rev.rev,
        ad_rev.rev,
        NOW()
      FROM active_u, new_u, lessons_c, games_c, ai_c, sub_rev, ad_rev
      ON CONFLICT (metric_date)
      DO UPDATE SET
        active_users_count = EXCLUDED.active_users_count,
        new_users_count = EXCLUDED.new_users_count,
        lessons_completed_count = EXCLUDED.lessons_completed_count,
        games_completed_count = EXCLUDED.games_completed_count,
        avg_session_minutes = EXCLUDED.avg_session_minutes,
        ai_requests_count = EXCLUDED.ai_requests_count,
        subscription_revenue_vnd = EXCLUDED.subscription_revenue_vnd,
        ad_revenue_vnd = EXCLUDED.ad_revenue_vnd,
        computed_at = NOW()
      RETURNING active_users_count, subscription_revenue_vnd, ad_revenue_vnd`,
      [dateKey, dayStartUtc, dayEndUtc],
    );

    const row = res.rows[0]!;
    return {
      metricDate: dateKey,
      activeUsersCount: row.active_users_count,
      subscriptionRevenueVnd: row.subscription_revenue_vnd,
      adRevenueVnd: row.ad_revenue_vnd,
    };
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

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Pool } from "pg";
import {
  WorkerEnvService,
  buildBullConnectionOptions,
} from "../config/env";

const GAME_MAINTENANCE_QUEUE = "game-maintenance";
const EXPIRE_JOB_NAME = "expire-overdue-game-sessions";

/**
 * BullMQ Worker định kỳ (QD-06): chuyển toàn bộ phiên game IN_PROGRESS
 * đã quá expires_at sang EXPIRED để không khóa AI Tutor vĩnh viễn.
 */
@Injectable()
export class ExpireGameSessionsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ExpireGameSessionsService.name);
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
    this.queue = new Queue(GAME_MAINTENANCE_QUEUE, { connection });
    this.worker = new Worker(
      GAME_MAINTENANCE_QUEUE,
      async () => {
        const count = await this.expireOverdueSessionsOnce();
        if (count > 0) {
          this.logger.log(
            `Đã chuyển ${count} phiên game quá hạn sang EXPIRED.`,
          );
        }
        return { expiredCount: count };
      },
      { connection },
    );

    await this.queue.upsertJobScheduler(
      "expire-overdue-game-sessions-every-minute",
      { every: 60_000 },
      { name: EXPIRE_JOB_NAME },
    );
  }

  async expireOverdueSessionsOnce(): Promise<number> {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }

    const res = await this.pool.query(
      `UPDATE game_sessions
       SET status = 'EXPIRED', completed_at = NOW()
       WHERE status = 'IN_PROGRESS' AND expires_at <= NOW()`,
    );
    return res.rowCount ?? 0;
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

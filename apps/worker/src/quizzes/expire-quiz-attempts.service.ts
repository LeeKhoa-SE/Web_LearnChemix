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

const QUIZ_MAINTENANCE_QUEUE = "quiz-maintenance";
const EXPIRE_QUIZ_JOB_NAME = "expire-overdue-quiz-attempts";

/**
 * BullMQ Worker định kỳ (QD-06): chuyển toàn bộ lượt làm bài Quiz IN_PROGRESS
 * đã quá expires_at sang TIMED_OUT để không khóa AI Tutor vĩnh viễn.
 */
@Injectable()
export class ExpireQuizAttemptsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ExpireQuizAttemptsService.name);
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
    this.queue = new Queue(QUIZ_MAINTENANCE_QUEUE, { connection });
    this.worker = new Worker(
      QUIZ_MAINTENANCE_QUEUE,
      async () => {
        const count = await this.expireOverdueAttemptsOnce();
        if (count > 0) {
          this.logger.log(
            `Đã chuyển ${count} lượt làm bài Quiz quá hạn sang TIMED_OUT.`,
          );
        }
        return { timedOutCount: count };
      },
      { connection },
    );

    await this.queue.upsertJobScheduler(
      "expire-overdue-quiz-attempts-every-minute",
      { every: 60_000 },
      { name: EXPIRE_QUIZ_JOB_NAME },
    );
  }

  async expireOverdueAttemptsOnce(): Promise<number> {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }

    const res = await this.pool.query(
      `UPDATE quiz_attempts
       SET status = 'TIMED_OUT'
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

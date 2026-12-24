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

const SUBSCRIPTION_MAINTENANCE_QUEUE = "subscription-maintenance";
const SUBSCRIPTION_MAINTENANCE_JOB = "expire-subscriptions-and-stale-payments";

export interface SubscriptionMaintenanceResult {
  expiredSubscriptions: number;
  failedStalePayments: number;
}

/**
 * BullMQ Worker định kỳ (lc-monetization, QD-21):
 * 1. Hạ trạng thái gói `user_subscriptions` từ ACTIVE -> EXPIRED khi quá `expires_at` (không tự động trừ tiền).
 * 2. Đánh dấu FAILED các giao dịch `payment_transactions` PENDING quá 30 phút & hủy bản ghi PENDING_PAYMENT tương ứng.
 */
@Injectable()
export class SubscriptionMaintenanceService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SubscriptionMaintenanceService.name);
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
    this.queue = new Queue(SUBSCRIPTION_MAINTENANCE_QUEUE, { connection });
    this.worker = new Worker(
      SUBSCRIPTION_MAINTENANCE_QUEUE,
      async () => {
        const res = await this.runMaintenanceOnce();
        if (res.expiredSubscriptions > 0 || res.failedStalePayments > 0) {
          this.logger.log(
            `Đã hết hạn ${res.expiredSubscriptions} gói thuê bao và đóng ${res.failedStalePayments} giao dịch chờ quá hạn.`,
          );
        }
        return res;
      },
      { connection },
    );

    await this.queue.upsertJobScheduler(
      "subscription-maintenance-every-5-minutes",
      { every: 5 * 60_000 },
      { name: SUBSCRIPTION_MAINTENANCE_JOB },
    );
  }

  async runMaintenanceOnce(): Promise<SubscriptionMaintenanceResult> {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }

    const expiredRes = await this.pool.query(
      `UPDATE user_subscriptions
       SET status = 'EXPIRED'
       WHERE status = 'ACTIVE' AND expires_at <= NOW()`,
    );

    const staleTxRes = await this.pool.query<{ subscription_id: string }>(
      `UPDATE payment_transactions
       SET status = 'FAILED'
       WHERE status = 'PENDING'
         AND created_at <= NOW() - INTERVAL '30 minutes'
       RETURNING subscription_id`,
    );

    const staleSubIds = staleTxRes.rows.map((r) => r.subscription_id);
    if (staleSubIds.length > 0) {
      await this.pool.query(
        `UPDATE user_subscriptions
         SET status = 'CANCELLED', cancelled_at = NOW()
         WHERE id = ANY($1::uuid[]) AND status = 'PENDING_PAYMENT'`,
        [staleSubIds],
      );
    }

    return {
      expiredSubscriptions: expiredRes.rowCount ?? 0,
      failedStalePayments: staleTxRes.rowCount ?? 0,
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

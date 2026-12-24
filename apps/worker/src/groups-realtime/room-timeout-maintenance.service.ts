import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import { Pool } from "pg";
import { WorkerEnvService, buildBullConnectionOptions } from "../config/env";

const ROOM_MAINTENANCE_QUEUE = "group-room-maintenance";
const EXPIRE_ROOMS_JOB = "cancel-inactive-group-rooms";

/**
 * BullMQ Worker định kỳ (QD-06, QD-17):
 * Hủy các phòng chơi nhóm không hoạt động quá 30 phút và giải phóng `game_sessions`
 * để không khóa AI Tutor của các thành viên vĩnh viễn.
 */
@Injectable()
export class RoomTimeoutMaintenanceService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RoomTimeoutMaintenanceService.name);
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
    this.queue = new Queue(ROOM_MAINTENANCE_QUEUE, { connection });
    this.worker = new Worker(
      ROOM_MAINTENANCE_QUEUE,
      async () => {
        const count = await this.cancelInactiveRoomsOnce();
        if (count > 0) {
          this.logger.log(
            `Đã hủy ${count} phòng chơi nhóm không hoạt động quá 30 phút và giải phóng game_sessions.`,
          );
        }
        return { cancelledRooms: count };
      },
      { connection },
    );

    await this.queue.upsertJobScheduler(
      "cancel-inactive-group-rooms-every-minute",
      { every: 60_000 },
      { name: EXPIRE_ROOMS_JOB },
    );
  }

  async cancelInactiveRoomsOnce(): Promise<number> {
    if (!this.pool) {
      this.pool = new Pool({
        connectionString: this.env.databaseUrl,
        max: 5,
        connectionTimeoutMillis: 5000,
      });
    }

    const cancelled = await this.pool.query<{ id: string }>(
      `UPDATE group_game_rooms
       SET status = 'CANCELLED', ended_at = NOW(), state_version = state_version + 1
       WHERE status IN ('WAITING', 'PLAYING')
         AND last_activity_at <= NOW() - INTERVAL '30 minutes'
       RETURNING id`,
    );

    const roomIds = cancelled.rows.map((r) => r.id);
    if (roomIds.length > 0) {
      await this.pool.query(
        `UPDATE game_sessions
         SET status = 'EXPIRED', completed_at = NOW()
         WHERE group_room_id = ANY($1::uuid[]) AND status = 'IN_PROGRESS'`,
        [roomIds],
      );
    }

    return roomIds.length;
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

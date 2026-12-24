import type { INestApplication } from "@nestjs/common";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import Redis from "ioredis";
import type { Server, ServerOptions } from "socket.io";
import { EnvService } from "../config/env.module";

/**
 * Socket.IO Adapter dùng `@socket.io/redis-adapter` để đồng bộ broadcast xuyên nhiều instance API
 * (`lc-groups-realtime`).
 */
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  constructor(
    app: INestApplication,
    private readonly env: EnvService,
  ) {
    super(app);
  }

  async connectToRedis(): Promise<void> {
    this.pubClient = new Redis(this.env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
    this.subClient = this.pubClient.duplicate();

    await Promise.all([
      this.waitReady(this.pubClient),
      this.waitReady(this.subClient),
    ]);

    this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
  }

  override createIOServer(
    port: number,
    options?: Partial<ServerOptions>,
  ): Server {
    const corsOrigins = this.env.corsOrigins;
    const mergedOptions = {
      ...options,
      cors: {
        origin: corsOrigins,
        credentials: true,
      },
      transports: ["websocket", "polling"],
    } as ServerOptions;
    const server = super.createIOServer(port, mergedOptions) as Server;

    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }
    return server;
  }

  async closeRedis(): Promise<void> {
    if (this.subClient) {
      await this.subClient.quit().catch(() => undefined);
      this.subClient = null;
    }
    if (this.pubClient) {
      await this.pubClient.quit().catch(() => undefined);
      this.pubClient = null;
    }
  }

  private waitReady(client: Redis): Promise<void> {
    if (client.status === "ready") {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const onReady = () => {
        client.off("error", onError);
        resolve();
      };
      const onError = (err: Error) => {
        client.off("ready", onReady);
        reject(err);
      };
      client.once("ready", onReady);
      client.once("error", onError);
    });
  }
}

import { Global, Injectable, Module } from "@nestjs/common";
import { parseWorkerEnv, type WorkerEnv } from "@learnchemix/shared-validation";
import type { ConnectionOptions } from "bullmq";

@Injectable()
export class WorkerEnvService {
  private readonly env: WorkerEnv;

  constructor() {
    this.env = parseWorkerEnv(process.env);
  }

  get nodeEnv(): WorkerEnv["NODE_ENV"] {
    return this.env.NODE_ENV;
  }

  get timezone(): WorkerEnv["APP_TIMEZONE"] {
    return this.env.APP_TIMEZONE;
  }

  get databaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  get redisUrl(): string {
    return this.env.REDIS_URL;
  }
}

export function buildBullConnectionOptions(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const port = parsed.port ? Number(parsed.port) : 6379;
  const dbText = parsed.pathname.replace("/", "");
  const db = dbText.length > 0 ? Number(dbText) : 0;

  return {
    host: parsed.hostname,
    port,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(Number.isFinite(db) && db > 0 ? { db } : {}),
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
  };
}

@Global()
@Module({
  providers: [WorkerEnvService],
  exports: [WorkerEnvService],
})
export class WorkerEnvModule {}

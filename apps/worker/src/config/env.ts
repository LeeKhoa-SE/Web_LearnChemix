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

  get s3Endpoint(): string {
    if (this.env.S3_ENDPOINT_URL) {
      return this.env.S3_ENDPOINT_URL;
    }
    const protocol = this.env.MINIO_USE_SSL ? "https" : "http";
    return `${protocol}://${this.env.MINIO_ENDPOINT}:${this.env.MINIO_PORT}`;
  }

  get s3Region(): string {
    return this.env.S3_REGION;
  }

  get s3AccessKey(): string {
    return this.env.MINIO_ACCESS_KEY;
  }

  get s3SecretKey(): string {
    return this.env.MINIO_SECRET_KEY;
  }

  get s3Bucket(): string {
    return this.env.MINIO_BUCKET;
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

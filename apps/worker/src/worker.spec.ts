import { NestFactory } from "@nestjs/core";
import { parseWorkerEnv } from "@learnchemix/shared-validation";
import { WorkerAppModule } from "./app.module";
import { buildBullConnectionOptions, WorkerEnvService } from "./config/env";

describe("Worker Bootstrap & Env", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it("khởi tạo WorkerAppModule thành công với cấu hình hợp lệ", async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      DATABASE_URL: "postgresql://learnchemix:learnchemix_dev@localhost:5432/learnchemix_dev",
      REDIS_URL: "redis://localhost:6379",
    };

    const ctx = await NestFactory.createApplicationContext(WorkerAppModule, {
      logger: false,
    });
    const env = ctx.get(WorkerEnvService);

    expect(env.nodeEnv).toBe("test");
    expect(env.timezone).toBe("Asia/Ho_Chi_Minh");
    expect(buildBullConnectionOptions(env.redisUrl)).toEqual({
      host: "localhost",
      port: 6379,
    });

    await ctx.close();
  });

  it("từ chối khởi động khi thiếu REDIS_URL", () => {
    expect(() =>
      parseWorkerEnv({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://learnchemix:learnchemix_dev@localhost:5432/learnchemix_dev",
      }),
    ).toThrow(/Cấu hình Worker không hợp lệ/);
  });
});

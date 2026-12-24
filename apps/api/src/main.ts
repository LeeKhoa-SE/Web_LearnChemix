import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureApiApp } from "./app.setup";
import { RedisIoAdapter } from "./groups-realtime/redis-io.adapter";

function loadMonorepoEnv(): void {
  const candidates = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
  ];
  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      loadEnv({ path: envPath });
    }
  }
}

async function bootstrap(): Promise<void> {
  loadMonorepoEnv();
  const app = await NestFactory.create(AppModule);
  const env = configureApiApp(app);

  const redisIoAdapter = new RedisIoAdapter(app, env);
  await redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter);

  await app.listen(env.port);
  const logger = new Logger("Bootstrap");
  logger.log(
    `LearnChemix API + Socket.IO (Redis Adapter) đang chạy tại http://localhost:${env.port}/api (${env.nodeEnv})`,
  );
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger("Bootstrap");
  logger.error(
    "Không thể khởi động API:",
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { WorkerAppModule } from "./app.module";
import { WorkerEnvService } from "./config/env";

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
  const appContext = await NestFactory.createApplicationContext(WorkerAppModule);
  appContext.enableShutdownHooks();

  const env = appContext.get(WorkerEnvService);
  const logger = new Logger("WorkerBootstrap");
  logger.log(
    `LearnChemix Worker đã khởi động (${env.nodeEnv}, múi giờ ${env.timezone})`,
  );
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger("WorkerBootstrap");
  logger.error(
    "Không thể khởi động Worker:",
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});

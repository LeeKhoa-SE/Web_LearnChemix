import { Global, Injectable, Module } from "@nestjs/common";
import { parseApiEnv, type ApiEnv } from "@learnchemix/shared-validation";

@Injectable()
export class EnvService {
  private readonly env: ApiEnv;

  constructor() {
    this.env = parseApiEnv(process.env);
  }

  get nodeEnv(): ApiEnv["NODE_ENV"] {
    return this.env.NODE_ENV;
  }

  get timezone(): ApiEnv["APP_TIMEZONE"] {
    return this.env.APP_TIMEZONE;
  }

  get port(): number {
    return this.env.API_PORT;
  }

  get corsOrigins(): string[] {
    return this.env.CORS_ORIGINS;
  }

  get swaggerEnabled(): boolean {
    return this.env.SWAGGER_ENABLED;
  }

  get databaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  get redisUrl(): string {
    return this.env.REDIS_URL;
  }
}

@Global()
@Module({
  providers: [EnvService],
  exports: [EnvService],
})
export class EnvModule {}

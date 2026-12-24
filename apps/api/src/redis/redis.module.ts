import { Global, Injectable, Logger, Module, OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { EnvService } from "../config/env.module";

const RATE_LIMIT_LUA_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return { current, ttl }
`;

export interface RateLimitResult {
  allowed: boolean;
  current: number;
  limit: number;
  retryAfterSeconds: number;
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(env: EnvService) {
    this.client = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: false,
    });
    this.client.on("error", (err) => {
      this.logger.error(`Lỗi kết nối Redis: ${err.message}`);
    });
  }

  getClient(): Redis {
    return this.client;
  }

  /**
   * Bộ đếm rate-limit nguyên tử trên Redis.
   * Nếu Redis lỗi sẽ ném exception để guard fail-closed theo 10-backend-nestjs.md.
   */
  async consumeRateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const windowMs = windowSeconds * 1000;
    const raw = (await this.client.eval(
      RATE_LIMIT_LUA_SCRIPT,
      1,
      key,
      String(windowMs),
    )) as [number, number];

    const current = Number(raw[0] ?? 0);
    const ttlMs = Math.max(0, Number(raw[1] ?? windowMs));

    return {
      allowed: current <= limit,
      current,
      limit,
      retryAfterSeconds: Math.ceil(ttlMs / 1000),
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status !== "end") {
      await this.client.quit();
    }
  }
}

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}

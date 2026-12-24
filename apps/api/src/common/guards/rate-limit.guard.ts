import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import type { Response } from "express";
import { RedisService } from "../../redis/redis.module";
import {
  RATE_LIMIT_KEY,
  type RateLimitOptions,
} from "../decorators/rate-limit.decorator";
import type { RequestWithId } from "../types/request-with-id";

function extractClientIp(request: RequestWithId): string {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim().length > 0) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  return request.ip || request.socket?.remoteAddress || "unknown";
}

/**
 * Guard giới hạn tần suất dùng Redis nguyên tử (fail-closed theo 10-backend-nestjs.md).
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) {
      return true;
    }

    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const response = http.getResponse<Response>();

    const subject =
      options.byUser && request.user?.userId
        ? `u:${request.user.userId}`
        : `ip:${extractClientIp(request)}`;
    const redisKey = `rl:${options.keyPrefix}:${subject}`;

    try {
      const result = await this.redis.consumeRateLimit(
        redisKey,
        options.limit,
        options.windowSeconds,
      );

      response.setHeader("X-RateLimit-Limit", String(result.limit));
      response.setHeader(
        "X-RateLimit-Remaining",
        String(Math.max(0, result.limit - result.current)),
      );

      if (!result.allowed) {
        response.setHeader("Retry-After", String(result.retryAfterSeconds));
        throw new HttpException(
          {
            code: API_ERROR_CODES.RATE_LIMITED,
            message:
              "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      return true;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      // Fail-closed: lỗi Redis không được cho qua
      this.logger.error(
        `RateLimitGuard fail-closed do lỗi Redis (${options.keyPrefix}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Hệ thống kiểm soát tần suất tạm gián đoạn. Vui lòng thử lại sau.",
      });
    }
  }
}

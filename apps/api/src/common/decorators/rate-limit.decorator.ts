import { SetMetadata } from "@nestjs/common";

export const RATE_LIMIT_KEY = "learnchemix:rateLimit";

export interface RateLimitOptions {
  keyPrefix: string;
  limit: number;
  windowSeconds: number;
  byUser?: boolean;
}

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);

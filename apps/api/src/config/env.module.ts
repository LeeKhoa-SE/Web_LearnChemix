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

  get appUrl(): string {
    return this.env.NEXT_PUBLIC_APP_URL;
  }

  get supabaseUrl(): string | undefined {
    return this.env.SUPABASE_URL;
  }

  get supabaseAnonKey(): string | undefined {
    return this.env.SUPABASE_ANON_KEY;
  }

  get supabaseServiceRoleKey(): string | undefined {
    return this.env.SUPABASE_SERVICE_ROLE_KEY;
  }

  get supabaseJwtAudience(): string {
    return this.env.SUPABASE_JWT_AUDIENCE;
  }

  get supabaseJwtSecret(): string | undefined {
    return this.env.SUPABASE_JWT_SECRET;
  }

  get supabaseJwksUrl(): string | undefined {
    if (this.env.SUPABASE_JWKS_URL) {
      return this.env.SUPABASE_JWKS_URL;
    }
    if (this.env.SUPABASE_URL) {
      return `${this.env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`;
    }
    return undefined;
  }

  get supabaseJwtIssuer(): string | undefined {
    if (!this.env.SUPABASE_URL) {
      return undefined;
    }
    return `${this.env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1`;
  }

  get resendApiKey(): string | undefined {
    return this.env.RESEND_API_KEY;
  }

  get resendFromEmail(): string {
    return this.env.RESEND_FROM_EMAIL;
  }

  get supportToEmail(): string {
    return this.env.SUPPORT_TO_EMAIL;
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

  get geminiApiKey(): string | undefined {
    return this.env.GEMINI_API_KEY;
  }

  get geminiModel(): string {
    return this.env.GEMINI_MODEL;
  }

  get aiDailyRequestLimitFree(): number {
    return this.env.AI_DAILY_REQUEST_LIMIT_FREE;
  }

  get aiDailyTokenLimitFree(): number {
    return this.env.AI_DAILY_TOKEN_LIMIT_FREE;
  }

  get aiTimeoutMs(): number {
    return this.env.AI_TIMEOUT_MS;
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

  get vnpayTmnCode(): string {
    return this.env.VNPAY_TMN_CODE;
  }

  get vnpayHashSecret(): string {
    return this.env.VNPAY_HASH_SECRET;
  }

  get vnpayPaymentUrl(): string {
    return this.env.VNPAY_PAYMENT_URL;
  }

  get momoPartnerCode(): string {
    return this.env.MOMO_PARTNER_CODE;
  }

  get momoAccessKey(): string {
    return this.env.MOMO_ACCESS_KEY;
  }

  get momoSecretKey(): string {
    return this.env.MOMO_SECRET_KEY;
  }

  get vietqrBankBin(): string {
    return this.env.VIETQR_BANK_BIN;
  }

  get vietqrAccountNo(): string {
    return this.env.VIETQR_ACCOUNT_NO;
  }

  get vietqrAccountName(): string {
    return this.env.VIETQR_ACCOUNT_NAME;
  }

  get vietqrWebhookSecret(): string {
    return this.env.VIETQR_WEBHOOK_SECRET;
  }
}

@Global()
@Module({
  providers: [EnvService],
  exports: [EnvService],
})
export class EnvModule {}

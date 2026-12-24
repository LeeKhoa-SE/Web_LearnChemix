import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]).default("development");

const booleanFlagSchema = z
  .enum(["true", "false"])
  .default("false")
  .transform((val) => val === "true");

const optionalNonEmptyString = z
  .string()
  .optional()
  .transform((val) => {
    if (val === undefined) {
      return undefined;
    }
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  });

const optionalUrlSchema = optionalNonEmptyString.refine(
  (val) => {
    if (val === undefined) {
      return true;
    }
    try {
      const parsed = new URL(val);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  },
  "Phải là URL http/https hợp lệ",
);

const postgresUrlSchema = z
  .string()
  .min(1, "DATABASE_URL không được để trống")
  .refine(
    (val) => val.startsWith("postgresql://") || val.startsWith("postgres://"),
    "DATABASE_URL phải bắt đầu bằng postgresql:// hoặc postgres://",
  );

const redisUrlSchema = z
  .string()
  .min(1, "REDIS_URL không được để trống")
  .refine(
    (val) => val.startsWith("redis://") || val.startsWith("rediss://"),
    "REDIS_URL phải bắt đầu bằng redis:// hoặc rediss://",
  );

const corsOriginsSchema = z
  .string()
  .min(1, "CORS_ORIGINS không được để trống")
  .transform((raw) =>
    raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .refine((origins) => origins.length > 0, "CORS_ORIGINS phải có ít nhất 1 origin")
  .refine(
    (origins) =>
      origins.every((origin) => {
        try {
          const parsed = new URL(origin);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      }),
    "CORS_ORIGINS phải là các URL http/https hợp lệ phân tách bằng dấu phẩy",
  );

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    APP_TIMEZONE: z.literal("Asia/Ho_Chi_Minh").default("Asia/Ho_Chi_Minh"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGINS: corsOriginsSchema,
    SWAGGER_ENABLED: booleanFlagSchema,
    DATABASE_URL: postgresUrlSchema,
    REDIS_URL: redisUrlSchema,
    NEXT_PUBLIC_APP_URL: optionalUrlSchema.transform(
      (val) => val ?? "http://localhost:3000",
    ),
    SUPABASE_URL: optionalUrlSchema,
    SUPABASE_ANON_KEY: optionalNonEmptyString,
    SUPABASE_SERVICE_ROLE_KEY: optionalNonEmptyString,
    SUPABASE_JWT_AUDIENCE: optionalNonEmptyString.transform(
      (val) => val ?? "authenticated",
    ),
    SUPABASE_JWT_SECRET: optionalNonEmptyString,
    SUPABASE_JWKS_URL: optionalUrlSchema,
    RESEND_API_KEY: optionalNonEmptyString,
    RESEND_FROM_EMAIL: optionalNonEmptyString.transform(
      (val) => val ?? "LearnChemix <noreply@learnchemix.edu.vn>",
    ),
    SUPPORT_TO_EMAIL: optionalNonEmptyString
      .refine(
        (val) => val === undefined || z.string().email().safeParse(val).success,
        "SUPPORT_TO_EMAIL phải là địa chỉ email hợp lệ",
      )
      .transform((val) => val ?? "support@learnchemix.edu.vn"),
    MINIO_ENDPOINT: optionalNonEmptyString.transform((val) => val ?? "localhost"),
    MINIO_PORT: z.coerce.number().int().min(1).max(65535).default(9000),
    MINIO_USE_SSL: booleanFlagSchema,
    MINIO_ACCESS_KEY: optionalNonEmptyString.transform((val) => val ?? "minioadmin"),
    MINIO_SECRET_KEY: optionalNonEmptyString.transform((val) => val ?? "minioadmin123"),
    MINIO_BUCKET: optionalNonEmptyString.transform((val) => val ?? "learnchemix-private"),
    S3_ENDPOINT_URL: optionalUrlSchema,
    S3_REGION: optionalNonEmptyString.transform((val) => val ?? "us-east-1"),
    GEMINI_API_KEY: optionalNonEmptyString,
    GEMINI_MODEL: optionalNonEmptyString.transform(
      (val) => val ?? "gemini-3.5-flash-lite",
    ),
    AI_DAILY_REQUEST_LIMIT_FREE: z.coerce.number().int().min(1).max(1000).default(15),
    AI_DAILY_TOKEN_LIMIT_FREE: z.coerce.number().int().min(500).max(1_000_000).default(25000),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(25000),
    // Cổng thanh toán Sandbox (QD-15, lc-monetization) — thay bằng khóa thật qua env khi lên production
    VNPAY_TMN_CODE: optionalNonEmptyString.transform((val) => val ?? "SANDBOX_VNPAY_TMN"),
    VNPAY_HASH_SECRET: optionalNonEmptyString.transform(
      (val) => val ?? "sandbox_vnpay_secret_change_me",
    ),
    VNPAY_PAYMENT_URL: optionalUrlSchema.transform(
      (val) => val ?? "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
    ),
    MOMO_PARTNER_CODE: optionalNonEmptyString.transform((val) => val ?? "SANDBOX_MOMO"),
    MOMO_ACCESS_KEY: optionalNonEmptyString.transform((val) => val ?? "sandbox_momo_access"),
    MOMO_SECRET_KEY: optionalNonEmptyString.transform(
      (val) => val ?? "sandbox_momo_secret_change_me",
    ),
    VIETQR_BANK_BIN: optionalNonEmptyString.transform((val) => val ?? "970436"),
    VIETQR_ACCOUNT_NO: optionalNonEmptyString.transform((val) => val ?? "0000000000"),
    VIETQR_ACCOUNT_NAME: optionalNonEmptyString.transform(
      (val) => val ?? "LEARNCHEMIX SANDBOX",
    ),
    VIETQR_WEBHOOK_SECRET: optionalNonEmptyString.transform(
      (val) => val ?? "sandbox_vietqr_secret_change_me",
    ),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === "production") {
      if (!val.SUPABASE_URL) {
        ctx.addIssue({
          code: "custom",
          path: ["SUPABASE_URL"],
          message: "Bắt buộc cấu hình SUPABASE_URL trong môi trường production",
        });
      }
      if (!val.SUPABASE_SERVICE_ROLE_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["SUPABASE_SERVICE_ROLE_KEY"],
          message: "Bắt buộc cấu hình SUPABASE_SERVICE_ROLE_KEY trong môi trường production",
        });
      }
      if (!val.RESEND_API_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["RESEND_API_KEY"],
          message: "Bắt buộc cấu hình RESEND_API_KEY trong môi trường production",
        });
      }
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  APP_TIMEZONE: z.literal("Asia/Ho_Chi_Minh").default("Asia/Ho_Chi_Minh"),
  DATABASE_URL: postgresUrlSchema,
  REDIS_URL: redisUrlSchema,
  MINIO_ENDPOINT: optionalNonEmptyString.transform((val) => val ?? "localhost"),
  MINIO_PORT: z.coerce.number().int().min(1).max(65535).default(9000),
  MINIO_USE_SSL: booleanFlagSchema,
  MINIO_ACCESS_KEY: optionalNonEmptyString.transform((val) => val ?? "minioadmin"),
  MINIO_SECRET_KEY: optionalNonEmptyString.transform((val) => val ?? "minioadmin123"),
  MINIO_BUCKET: optionalNonEmptyString.transform((val) => val ?? "learnchemix-private"),
  S3_ENDPOINT_URL: optionalUrlSchema,
  S3_REGION: optionalNonEmptyString.transform((val) => val ?? "us-east-1"),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export const webEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url("NEXT_PUBLIC_API_URL phải là URL hợp lệ"),
  NEXT_PUBLIC_APP_URL: z.string().url("NEXT_PUBLIC_APP_URL phải là URL hợp lệ"),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrlSchema,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmptyString,
});

export type WebEnv = z.infer<typeof webEnvSchema>;

function formatEnvIssues(prefix: string, issues: z.ZodIssue[]): Error {
  const details = issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  return new Error(`${prefix} không hợp lệ: ${details}`);
}

export function parseApiEnv(raw: Record<string, string | undefined>): ApiEnv {
  const result = apiEnvSchema.safeParse(raw);
  if (!result.success) {
    throw formatEnvIssues("Cấu hình API", result.error.issues);
  }
  return result.data;
}

export function parseWorkerEnv(raw: Record<string, string | undefined>): WorkerEnv {
  const result = workerEnvSchema.safeParse(raw);
  if (!result.success) {
    throw formatEnvIssues("Cấu hình Worker", result.error.issues);
  }
  return result.data;
}

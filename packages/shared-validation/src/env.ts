import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]).default("development");

const booleanFlagSchema = z
  .enum(["true", "false"])
  .default("false")
  .transform((val) => val === "true");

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

export const apiEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  APP_TIMEZONE: z.literal("Asia/Ho_Chi_Minh").default("Asia/Ho_Chi_Minh"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: corsOriginsSchema,
  SWAGGER_ENABLED: booleanFlagSchema,
  DATABASE_URL: postgresUrlSchema,
  REDIS_URL: redisUrlSchema,
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  APP_TIMEZONE: z.literal("Asia/Ho_Chi_Minh").default("Asia/Ho_Chi_Minh"),
  DATABASE_URL: postgresUrlSchema,
  REDIS_URL: redisUrlSchema,
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export const webEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url("NEXT_PUBLIC_API_URL phải là URL hợp lệ"),
  NEXT_PUBLIC_APP_URL: z.string().url("NEXT_PUBLIC_APP_URL phải là URL hợp lệ"),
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

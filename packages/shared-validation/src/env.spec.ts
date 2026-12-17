import { describe, expect, it } from "vitest";
import { paginationQuerySchema, parseApiEnv, parseWorkerEnv } from "./index";

describe("shared-validation env & pagination", () => {
  it("chấp nhận cấu hình API hợp lệ", () => {
    const parsed = parseApiEnv({
      NODE_ENV: "development",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      API_PORT: "4000",
      CORS_ORIGINS: "http://localhost:3000, https://learnchemix.vn",
      SWAGGER_ENABLED: "true",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      REDIS_URL: "redis://localhost:6379",
    });

    expect(parsed.API_PORT).toBe(4000);
    expect(parsed.CORS_ORIGINS).toEqual([
      "http://localhost:3000",
      "https://learnchemix.vn",
    ]);
    expect(parsed.SWAGGER_ENABLED).toBe(true);
    expect(parsed.APP_TIMEZONE).toBe("Asia/Ho_Chi_Minh");
  });

  it("từ chối cấu hình API khi thiếu DATABASE_URL hoặc CORS sai định dạng", () => {
    expect(() =>
      parseApiEnv({
        CORS_ORIGINS: "not-a-url",
        REDIS_URL: "redis://localhost:6379",
      }),
    ).toThrow(/Cấu hình API không hợp lệ/);
  });

  it("từ chối cấu hình Worker khi thiếu REDIS_URL", () => {
    expect(() =>
      parseWorkerEnv({
        DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
      }),
    ).toThrow(/Cấu hình Worker không hợp lệ/);
  });

  it("giới hạn phân trang tối đa 100 bản ghi", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(() => paginationQuerySchema.parse({ limit: 101 })).toThrow();
  });
});

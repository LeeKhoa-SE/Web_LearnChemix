import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { parseApiEnv } from "@learnchemix/shared-validation";
import request from "supertest";
import { AppModule } from "../app.module";
import { configureApiApp } from "../app.setup";

describe("Health & Error Envelope (e2e)", () => {
  let app: INestApplication;
  const originalEnv = process.env;

  beforeAll(async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "test",
      APP_TIMEZONE: "Asia/Ho_Chi_Minh",
      API_PORT: "4000",
      CORS_ORIGINS: "http://localhost:3000",
      SWAGGER_ENABLED: "false",
      DATABASE_URL: "postgresql://learnchemix:learnchemix_dev@localhost:5432/learnchemix_dev",
      REDIS_URL: "redis://localhost:6379",
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApiApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    process.env = originalEnv;
  });

  it("GET /api/health trả về 200 với wrapper { data, meta } và header x-request-id", async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server).get("/api/health").expect(200);

    const requestIdHeader = response.headers["x-request-id"];
    expect(typeof requestIdHeader).toBe("string");
    expect(response.body).toEqual({
      data: {
        status: "ok",
        service: "learnchemix-api",
        environment: "test",
        timezone: "Asia/Ho_Chi_Minh",
        timestamp: expect.any(String),
      },
      meta: {
        requestId: requestIdHeader,
      },
    });
  });

  it("GET /api/khong-ton-tai trả về 404 đúng định dạng lỗi chuẩn hóa", async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server)
      .get("/api/khong-ton-tai")
      .set("x-request-id", "req-test-404")
      .expect(404);

    expect(response.headers["x-request-id"]).toBe("req-test-404");
    expect(response.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: expect.any(String),
        details: null,
        requestId: "req-test-404",
      },
    });
  });

  it("Từ chối origin không nằm trong CORS allowlist", async () => {
    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(server)
      .get("/api/health")
      .set("Origin", "https://evil-domain.example")
      .expect(200);

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("Env startup ném lỗi rõ ràng khi thiếu biến môi trường bắt buộc", () => {
    expect(() =>
      parseApiEnv({
        NODE_ENV: "development",
      }),
    ).toThrow(/Cấu hình API không hợp lệ/);
  });
});

import { describe, expect, it } from "vitest";
import {
  buildWebhookCanonicalPayload,
  computeExtendedSubscriptionWindow,
  createCheckoutSchema,
  sanitizeWebhookPayloadForStorage,
} from "./monetization";

describe("monetization shared-validation helpers", () => {
  it("tạo chuỗi ký chuẩn hóa và từ chối trường thừa trong createCheckoutSchema", () => {
    expect(
      buildWebhookCanonicalPayload({
        provider: "VNPAY",
        providerTxnRef: "LC-VNPAY-123456",
        amountVnd: 49000,
        status: "SUCCEEDED",
      }),
    ).toBe("VNPAY|LC-VNPAY-123456|49000|SUCCEEDED");

    const invalid = createCheckoutSchema.safeParse({
      planCode: "STUDENT_PREMIUM",
      billingCycle: "MONTHLY",
      provider: "VNPAY",
      amountVnd: 1000, // client tuyệt đối không được gửi giá
    });
    expect(invalid.success).toBe(false);
  });

  it("lọc bỏ signature/secret/cardNumber trước khi lưu raw_webhook_payload", () => {
    const clean = sanitizeWebhookPayloadForStorage({
      providerTxnRef: "LC-123",
      amountVnd: 49000,
      signature: "secret-sig",
      cardNumber: "4111-1111",
      status: "SUCCEEDED",
    });
    expect(clean).toEqual({
      providerTxnRef: "LC-123",
      amountVnd: 49000,
      status: "SUCCEEDED",
    });
  });

  it("nối tiếp expires_at khi người dùng mua gói lúc gói cũ vẫn còn hạn", () => {
    const now = new Date("2026-12-18T00:00:00.000Z");
    const existingExp = new Date("2027-01-10T00:00:00.000Z");
    const extended = computeExtendedSubscriptionWindow({
      now,
      billingCycle: "MONTHLY",
      currentExpiresAt: existingExp,
    });
    expect(extended.expiresAt.getTime()).toBe(
      existingExp.getTime() + 30 * 86_400_000,
    );
  });
});

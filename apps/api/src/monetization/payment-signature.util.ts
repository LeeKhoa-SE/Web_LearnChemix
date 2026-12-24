import { createHmac, timingSafeEqual } from "node:crypto";
import { buildWebhookCanonicalPayload } from "@learnchemix/shared-validation";
import type { PaymentProvider } from "@learnchemix/api-contracts";

export function computeWebhookSignature(params: {
  provider: PaymentProvider;
  providerTxnRef: string;
  amountVnd: number;
  status: "SUCCEEDED" | "FAILED";
  secret: string;
}): string {
  const algo = params.provider === "VNPAY" ? "sha512" : "sha256";
  const canonical = buildWebhookCanonicalPayload(params);
  return createHmac(algo, params.secret).update(canonical, "utf8").digest("hex");
}

export function verifyWebhookSignatureTimingSafe(
  expectedHex: string,
  receivedHex: string,
): boolean {
  const a = Buffer.from(expectedHex.toLowerCase(), "utf8");
  const b = Buffer.from(receivedHex.trim().toLowerCase(), "utf8");
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  return timingSafeEqual(a, b);
}

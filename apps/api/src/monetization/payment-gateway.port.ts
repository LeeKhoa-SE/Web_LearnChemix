import { createHmac } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { CheckoutSessionDto, PaymentProvider } from "@learnchemix/api-contracts";
import { EnvService } from "../config/env.module";
import {
  computeWebhookSignature,
  verifyWebhookSignatureTimingSafe,
} from "./payment-signature.util";

export interface GatewayCheckoutRequest {
  provider: PaymentProvider;
  providerTxnRef: string;
  amountVnd: number;
  orderInfo: string;
  returnUrl: string;
}

export interface GatewayCheckoutResult {
  paymentUrl: string | null;
  bankQrInfo: CheckoutSessionDto["bankQrInfo"];
}

export const PAYMENT_GATEWAY_PORT = Symbol("PAYMENT_GATEWAY_PORT");

export interface PaymentGatewayPort {
  createPaymentIntent(input: GatewayCheckoutRequest): GatewayCheckoutResult;
  verifyWebhookSignature(input: {
    provider: PaymentProvider;
    providerTxnRef: string;
    amountVnd: number;
    status: "SUCCEEDED" | "FAILED";
    signature: string;
  }): boolean;
}

/**
 * Adapter cổng thanh toán Sandbox (VNPay HMAC-SHA512, MoMo HMAC-SHA256, VietQR) theo QD-15.
 * TODO(chủ dự án): Trước khi lên production, thay bằng khóa merchant thật và kiểm tra luồng IPN/return trên môi trường chính thức của VNPay/MoMo.
 */
@Injectable()
export class SandboxPaymentGatewayAdapter implements PaymentGatewayPort {
  constructor(private readonly env: EnvService) {}

  createPaymentIntent(input: GatewayCheckoutRequest): GatewayCheckoutResult {
    if (input.provider === "VNPAY") {
      const params = new URLSearchParams({
        vnp_Version: "2.1.0",
        vnp_Command: "pay",
        vnp_TmnCode: this.env.vnpayTmnCode,
        vnp_Amount: String(input.amountVnd * 100),
        vnp_CurrCode: "VND",
        vnp_TxnRef: input.providerTxnRef,
        vnp_OrderInfo: input.orderInfo,
        vnp_ReturnUrl: input.returnUrl,
      });
      const secureHash = createHmac("sha512", this.env.vnpayHashSecret)
        .update(params.toString(), "utf8")
        .digest("hex");
      params.set("vnp_SecureHash", secureHash);

      return {
        paymentUrl: `${this.env.vnpayPaymentUrl}?${params.toString()}`,
        bankQrInfo: null,
      };
    }

    if (input.provider === "MOMO") {
      const rawSignature = `accessKey=${this.env.momoAccessKey}&amount=${input.amountVnd}&orderId=${input.providerTxnRef}&orderInfo=${input.orderInfo}&partnerCode=${this.env.momoPartnerCode}&redirectUrl=${input.returnUrl}`;
      const signature = createHmac("sha256", this.env.momoSecretKey)
        .update(rawSignature, "utf8")
        .digest("hex");
      const params = new URLSearchParams({
        partnerCode: this.env.momoPartnerCode,
        orderId: input.providerTxnRef,
        amount: String(input.amountVnd),
        orderInfo: input.orderInfo,
        redirectUrl: input.returnUrl,
        signature,
      });
      return {
        paymentUrl: `https://test-payment.momo.vn/v2/gateway/pay?${params.toString()}`,
        bankQrInfo: null,
      };
    }

    return {
      paymentUrl: null,
      bankQrInfo: {
        bankBin: this.env.vietqrBankBin,
        accountNo: this.env.vietqrAccountNo,
        accountName: this.env.vietqrAccountName,
        transferContent: input.providerTxnRef,
        amountVnd: input.amountVnd,
        note: "Chế độ Sandbox: chuyển khoản đúng nội dung để hệ thống đối soát hoặc Quản trị viên xác nhận thủ công.",
      },
    };
  }

  verifyWebhookSignature(input: {
    provider: PaymentProvider;
    providerTxnRef: string;
    amountVnd: number;
    status: "SUCCEEDED" | "FAILED";
    signature: string;
  }): boolean {
    const secret = this.getWebhookSecret(input.provider);
    const expected = computeWebhookSignature({
      provider: input.provider,
      providerTxnRef: input.providerTxnRef,
      amountVnd: input.amountVnd,
      status: input.status,
      secret,
    });
    return verifyWebhookSignatureTimingSafe(expected, input.signature);
  }

  private getWebhookSecret(provider: PaymentProvider): string {
    if (provider === "VNPAY") {
      return this.env.vnpayHashSecret;
    }
    if (provider === "MOMO") {
      return this.env.momoSecretKey;
    }
    return this.env.vietqrWebhookSecret;
  }
}

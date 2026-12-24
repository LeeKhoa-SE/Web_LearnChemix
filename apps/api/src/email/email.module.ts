import { Global, Inject, Injectable, Logger, Module } from "@nestjs/common";
import { Resend } from "resend";
import { EnvService } from "../config/env.module";

export interface ParentalConsentEmailPayload {
  userId: string;
  studentDisplayName: string;
  guardianEmail: string;
  verifyUrl: string;
  policyVersion: string;
  expiresAtIso: string;
}

export interface SupportContactEmailPayload {
  referenceId: string;
  category: string;
  replyEmail: string;
  subject: string;
  message: string;
  submittedAtIso: string;
}

export interface EmailProvider {
  sendParentalConsentRequest(payload: ParentalConsentEmailPayload): Promise<void>;
  sendSupportContact(
    payload: SupportContactEmailPayload,
  ): Promise<"RESEND" | "DEV_FALLBACK">;
}

export const EMAIL_PROVIDER = Symbol("EMAIL_PROVIDER");

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

@Injectable()
export class ResendEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ResendEmailProvider.name);
  private readonly resend: Resend | null;
  private readonly fromEmail: string;
  private readonly supportToEmail: string;
  private readonly isProduction: boolean;

  constructor(env: EnvService) {
    this.fromEmail = env.resendFromEmail;
    this.supportToEmail = env.supportToEmail;
    this.isProduction = env.nodeEnv === "production";
    this.resend = env.resendApiKey ? new Resend(env.resendApiKey) : null;
  }

  async sendParentalConsentRequest(
    payload: ParentalConsentEmailPayload,
  ): Promise<void> {
    const safeName = escapeHtml(payload.studentDisplayName);
    const safeUrl = escapeHtml(payload.verifyUrl);
    const safePolicy = escapeHtml(payload.policyVersion);

    if (!this.resend) {
      if (this.isProduction) {
        throw new Error("Thiếu RESEND_API_KEY trong môi trường production.");
      }
      // Không ghi email hay token thô vào log theo 01-bao-mat-va-tre-em.md
      this.logger.warn(
        `[DevEmailFallback] Chưa cấu hình RESEND_API_KEY — bỏ qua gửi email thật cho yêu cầu đồng ý phụ huynh của userId=${payload.userId} (policy=${payload.policyVersion}).`,
      );
      return;
    }

    const result = await this.resend.emails.send({
      from: this.fromEmail,
      to: payload.guardianEmail,
      subject: "[LearnChemix] Xác nhận đồng ý của phụ huynh cho học sinh dưới 16 tuổi",
      html: `
        <div style="font-family: Nunito, Arial, sans-serif; color: #302C47; line-height: 1.6;">
          <h2>Xác nhận đồng ý của phụ huynh / người giám hộ</h2>
          <p>Học sinh <strong>${safeName}</strong> đã đăng ký tài khoản học Hóa học trên LearnChemix và gửi yêu cầu xác nhận của phụ huynh trước khi sử dụng các gói nâng cao (Chính sách phiên bản ${safePolicy}).</p>
          <p>Liên kết xác nhận dùng một lần (hết hạn lúc ${escapeHtml(payload.expiresAtIso)}):</p>
          <p><a href="${safeUrl}" style="display:inline-block;padding:12px 20px;background:#5148C9;color:#FFFFFF;text-decoration:none;border-radius:10px;font-weight:bold;">Xem chính sách và Xác nhận</a></p>
          <p>Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.</p>
        </div>
      `,
    });

    if (result.error) {
      this.logger.error(
        `Không thể gửi email xác nhận phụ huynh cho userId=${payload.userId}: ${result.error.message}`,
      );
      throw new Error("Không thể gửi email xác nhận phụ huynh lúc này.");
    }

    this.logger.log(
      `Đã gửi email xác nhận phụ huynh qua Resend cho userId=${payload.userId}.`,
    );
  }

  async sendSupportContact(
    payload: SupportContactEmailPayload,
  ): Promise<"RESEND" | "DEV_FALLBACK"> {
    const safeCategory = escapeHtml(payload.category);
    const safeReplyEmail = escapeHtml(payload.replyEmail);
    const safeSubject = escapeHtml(payload.subject);
    const safeMessage = escapeHtml(payload.message).replaceAll("\n", "<br />");
    const safeRef = escapeHtml(payload.referenceId);

    if (!this.resend) {
      if (this.isProduction) {
        throw new Error("Thiếu RESEND_API_KEY trong môi trường production.");
      }
      // Tuyệt đối không ghi email hay nội dung nhạy cảm vào log (01-bao-mat-va-tre-em.md)
      this.logger.warn(
        `[DevEmailFallback] Chưa cấu hình RESEND_API_KEY — bỏ qua gửi email hỗ trợ thật (ref=${payload.referenceId}, category=${payload.category}).`,
      );
      return "DEV_FALLBACK";
    }

    const result = await this.resend.emails.send({
      from: this.fromEmail,
      to: this.supportToEmail,
      replyTo: payload.replyEmail,
      subject: `[LearnChemix Hỗ trợ · ${payload.category}] ${payload.subject}`,
      html: `
        <div style="font-family: Nunito, Arial, sans-serif; color: #302C47; line-height: 1.6;">
          <h2>Yêu cầu hỗ trợ mới từ LearnChemix</h2>
          <p><strong>Mã tham chiếu:</strong> ${safeRef}</p>
          <p><strong>Chủ đề:</strong> ${safeCategory}</p>
          <p><strong>Email nhận phản hồi:</strong> ${safeReplyEmail}</p>
          <p><strong>Thời điểm gửi (UTC):</strong> ${escapeHtml(payload.submittedAtIso)}</p>
          <hr />
          <p><strong>Tiêu đề:</strong> ${safeSubject}</p>
          <p>${safeMessage}</p>
        </div>
      `,
    });

    if (result.error) {
      this.logger.error(
        `Không thể gửi email hỗ trợ ref=${payload.referenceId}: ${result.error.message}`,
      );
      throw new Error("Không thể gửi yêu cầu hỗ trợ lúc này.");
    }

    this.logger.log(
      `Đã gửi yêu cầu hỗ trợ qua Resend (ref=${payload.referenceId}, category=${payload.category}).`,
    );
    return "RESEND";
  }
}

@Injectable()
export class EmailService {
  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
  ) {}

  async sendParentalConsentRequest(
    payload: ParentalConsentEmailPayload,
  ): Promise<void> {
    await this.provider.sendParentalConsentRequest(payload);
  }

  async sendSupportContact(
    payload: SupportContactEmailPayload,
  ): Promise<"RESEND" | "DEV_FALLBACK"> {
    return this.provider.sendSupportContact(payload);
  }
}

@Global()
@Module({
  providers: [
    ResendEmailProvider,
    {
      provide: EMAIL_PROVIDER,
      useExisting: ResendEmailProvider,
    },
    EmailService,
  ],
  exports: [EMAIL_PROVIDER, EmailService],
})
export class EmailModule {}

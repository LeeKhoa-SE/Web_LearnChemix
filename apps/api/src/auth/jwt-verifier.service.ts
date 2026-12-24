import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { API_ERROR_CODES, uuidParamSchema } from "@learnchemix/shared-validation";
import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTPayload,
} from "jose";
import { EnvService } from "../config/env.module";

export interface VerifiedJwtClaims {
  authUserId: string;
  email: string;
  emailVerified: boolean;
  aal: "aal1" | "aal2";
  provider: string;
  isOAuth: boolean;
  suggestedDisplayName: string;
  exp?: number;
}

const ASYMMETRIC_ALGS = new Set([
  "RS256",
  "RS384",
  "RS512",
  "ES256",
  "ES384",
  "ES512",
  "PS256",
  "PS384",
  "PS512",
  "EdDSA",
]);

@Injectable()
export class JwtVerifierService {
  private readonly logger = new Logger(JwtVerifierService.name);
  private jwksUrlCache: string | null = null;
  private jwksGetter: ReturnType<typeof createRemoteJWKSet> | null = null;

  constructor(private readonly env: EnvService) {}

  private getRemoteJwks(jwksUrl: string): ReturnType<typeof createRemoteJWKSet> {
    if (!this.jwksGetter || this.jwksUrlCache !== jwksUrl) {
      this.jwksUrlCache = jwksUrl;
      this.jwksGetter = createRemoteJWKSet(new URL(jwksUrl));
    }
    return this.jwksGetter;
  }

  async verifyAccessToken(token: string): Promise<VerifiedJwtClaims> {
    if (!token || token.length > 8192) {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Token xác thực không hợp lệ.",
      });
    }

    let alg: string | undefined;
    try {
      const header = decodeProtectedHeader(token);
      alg = header.alg;
    } catch {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Token xác thực không đúng định dạng.",
      });
    }

    if (!alg || alg.toLowerCase() === "none") {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Thuật toán ký token không được chấp nhận.",
      });
    }

    const issuer = this.env.supabaseJwtIssuer;
    const audience = this.env.supabaseJwtAudience;
    const verifyOptions: Parameters<typeof jwtVerify>[2] = {
      audience,
      ...(issuer ? { issuer } : {}),
    };

    let payload: JWTPayload;
    try {
      if (ASYMMETRIC_ALGS.has(alg)) {
        const jwksUrl = this.env.supabaseJwksUrl;
        if (!jwksUrl) {
          this.logger.error("Thiếu cấu hình SUPABASE_URL hoặc SUPABASE_JWKS_URL để xác minh JWT.");
          throw new UnauthorizedException({
            code: API_ERROR_CODES.UNAUTHENTICATED,
            message: "Hệ thống xác thực chưa sẵn sàng.",
          });
        }
        const jwks = this.getRemoteJwks(jwksUrl);
        const verified = await jwtVerify(token, jwks, verifyOptions);
        payload = verified.payload;
      } else if (alg === "HS256" && this.env.supabaseJwtSecret) {
        const secretKey = new TextEncoder().encode(this.env.supabaseJwtSecret);
        const verified = await jwtVerify(token, secretKey, {
          ...verifyOptions,
          algorithms: ["HS256"],
        });
        payload = verified.payload;
      } else {
        throw new UnauthorizedException({
          code: API_ERROR_CODES.UNAUTHENTICATED,
          message: "Phương thức ký token không được hỗ trợ.",
        });
      }
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
      });
    }

    const sub = payload.sub;
    const emailRaw = payload["email"];
    if (
      typeof sub !== "string" ||
      !uuidParamSchema.safeParse(sub).success ||
      typeof emailRaw !== "string" ||
      emailRaw.trim().length === 0
    ) {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Token thiếu thông tin định danh người dùng hợp lệ.",
      });
    }

    const email = emailRaw.trim().toLowerCase();
    const appMetadata =
      typeof payload["app_metadata"] === "object" &&
      payload["app_metadata"] !== null
        ? (payload["app_metadata"] as Record<string, unknown>)
        : {};
    const provider =
      typeof appMetadata["provider"] === "string"
        ? appMetadata["provider"]
        : "email";
    const isOAuth = provider !== "email";

    // Chỉ tin claim cấp cao email_verified hoặc xác nhận từ Supabase (không tin user_metadata cho vai trò/quyền)
    const emailVerifiedClaim = payload["email_verified"];
    const emailVerified =
      typeof emailVerifiedClaim === "boolean"
        ? emailVerifiedClaim
        : !isOAuth;

    const aal = payload["aal"] === "aal2" ? "aal2" : "aal1";
    const emailPrefix = email.split("@")[0] ?? "Học viên";
    const suggestedDisplayName = emailPrefix.slice(0, 80) || "Học viên";

    return {
      authUserId: sub,
      email,
      emailVerified,
      aal,
      provider,
      isOAuth,
      suggestedDisplayName,
      exp: typeof payload.exp === "number" ? payload.exp : undefined,
    };
  }
}

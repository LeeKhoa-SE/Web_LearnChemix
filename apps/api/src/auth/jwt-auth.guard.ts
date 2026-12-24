import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator";
import type { RequestWithId } from "../common/types/request-with-id";
import { AuthIdentityService } from "./auth-identity.service";
import { JwtVerifierService } from "./jwt-verifier.service";

/**
 * Guard xác thực toàn cục (mặc định yêu cầu đăng nhập trừ @Public()).
 * Fail-closed: mọi lỗi xác minh chữ ký hoặc lỗi DB đều từ chối truy cập.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly jwtVerifier: JwtVerifierService,
    private readonly authIdentity: AuthIdentityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    if (context.getType() === "ws") {
      const wsClient = context.switchToWs().getClient<{
        data?: { user?: unknown; tokenExpMs?: number };
      }>();
      const hasValidUser = Boolean(wsClient?.data?.user);
      const isExpired =
        typeof wsClient?.data?.tokenExpMs === "number" &&
        Date.now() >= wsClient.data.tokenExpMs;
      return hasValidUser && !isExpired;
    }

    const request = context.switchToHttp().getRequest<RequestWithId>();
    const authHeader = request.headers.authorization;
    if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Thiếu thông tin xác thực (Bearer token).",
      });
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Token xác thực không được để trống.",
      });
    }

    try {
      const claims = await this.jwtVerifier.verifyAccessToken(token);
      request.user = await this.authIdentity.resolveOrProvisionUser(claims);
      return true;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      this.logger.error(
        `JwtAuthGuard fail-closed do lỗi hạ tầng: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Hệ thống xác thực tạm gián đoạn. Vui lòng thử lại sau.",
      });
    }
  }
}

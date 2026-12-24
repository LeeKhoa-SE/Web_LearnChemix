import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { RoleCode } from "@learnchemix/api-contracts";
import { ADMIN_ROLE_CODES, API_ERROR_CODES } from "@learnchemix/shared-validation";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { REQUIRE_ADMIN_2FA_KEY } from "../decorators/require-admin-2fa.decorator";
import { ROLES_KEY } from "../decorators/roles.decorator";
import type { RequestWithId } from "../types/request-with-id";

const ADMIN_ROLE_SET = new Set<string>(ADMIN_ROLE_CODES);

/**
 * Bắt buộc 2FA (JWT aal === 'aal2') cho mọi endpoint quản trị (QD-04 & 01-bao-mat-va-tre-em.md).
 * Fail-closed: nếu thiếu user hoặc mfaVerified !== true sẽ từ chối.
 */
@Injectable()
export class Admin2faGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const explicitRequire = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_ADMIN_2FA_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredRoles = this.reflector.getAllAndOverride<RoleCode[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const isAdminOnlyRoute =
      Array.isArray(requiredRoles) &&
      requiredRoles.length > 0 &&
      requiredRoles.every((role) => ADMIN_ROLE_SET.has(role));

    if (!explicitRequire && !isAdminOnlyRoute) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithId>();
    const user = request.user;
    if (!user || !user.mfaVerified) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message:
          "Tài khoản quản trị bắt buộc xác thực 2 yếu tố (2FA) trước khi truy cập khu vực quản trị.",
      });
    }

    return true;
  }
}

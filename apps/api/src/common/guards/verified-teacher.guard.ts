import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { REQUIRE_VERIFIED_TEACHER_KEY } from "../decorators/require-verified-teacher.decorator";
import type { RequestWithId } from "../types/request-with-id";

/**
 * Chặn Giáo viên chưa được SUPER_ADMIN xác minh (verification_status !== 'VERIFIED')
 * khỏi mọi nghiệp vụ lớp học / giao bài / tài nguyên TEACHER_ONLY (QD-14).
 */
@Injectable()
export class VerifiedTeacherGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const required = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_VERIFIED_TEACHER_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithId>();
    const user = request.user;

    if (
      !user ||
      !user.roles.includes("TEACHER") ||
      user.teacherVerificationStatus !== "VERIFIED"
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message:
          "Tài khoản Giáo viên cần được quản trị viên xác minh (VERIFIED) trước khi sử dụng không gian giảng dạy.",
      });
    }

    return true;
  }
}

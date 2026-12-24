import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { REQUIRE_OWNER_PARAM_KEY } from "../decorators/require-owner.decorator";
import type { RequestWithId } from "../types/request-with-id";

@Injectable()
export class ResourceOwnerGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const ownerParamKey = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRE_OWNER_PARAM_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!ownerParamKey) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithId>();
    const user = request.user;
    const targetId = request.params?.[ownerParamKey];

    if (!user || typeof targetId !== "string" || targetId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn chỉ được truy cập tài nguyên thuộc sở hữu của chính mình.",
      });
    }

    return true;
  }
}

import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import type { AuthenticatedUser } from "../types/authenticated-user";
import type { RequestWithId } from "../types/request-with-id";

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<RequestWithId>();
    if (!request.user) {
      throw new UnauthorizedException({
        code: API_ERROR_CODES.UNAUTHENTICATED,
        message: "Bạn cần đăng nhập để thực hiện thao tác này.",
      });
    }
    return request.user;
  },
);

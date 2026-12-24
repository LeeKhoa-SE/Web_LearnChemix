import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import type { ApiSuccessResponse } from "@learnchemix/api-contracts";
import { map, type Observable } from "rxjs";
import type { RequestWithId } from "../types/request-with-id";

function isWrappedResponse(value: unknown): value is ApiSuccessResponse<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "data" in value &&
    "meta" in value
  );
}

@Injectable()
export class ResponseWrapperInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    if (context.getType() !== "http") {
      return next.handle();
    }
    const request = context.switchToHttp().getRequest<RequestWithId>();

    return next.handle().pipe(
      map((payload: unknown) => {
        if (isWrappedResponse(payload)) {
          return {
            data: payload.data,
            meta: {
              ...(request.requestId ? { requestId: request.requestId } : {}),
              ...payload.meta,
            },
          };
        }

        return {
          data: payload,
          meta: request.requestId ? { requestId: request.requestId } : {},
        };
      }),
    );
  }
}

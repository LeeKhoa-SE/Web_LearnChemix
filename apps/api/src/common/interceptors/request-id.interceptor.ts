import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Response } from "express";
import type { Observable } from "rxjs";
import type { RequestWithId } from "../types/request-with-id";

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") {
      return next.handle();
    }
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const response = http.getResponse<Response>();

    const headerValue = request.headers["x-request-id"];
    const incomingId =
      typeof headerValue === "string" &&
      headerValue.trim().length > 0 &&
      headerValue.length <= 128
        ? headerValue.trim()
        : undefined;

    const requestId = request.requestId ?? incomingId ?? randomUUID();
    request.requestId = requestId;
    response.setHeader("x-request-id", requestId);

    return next.handle();
  }
}

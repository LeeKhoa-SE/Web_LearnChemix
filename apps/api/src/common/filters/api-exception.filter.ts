import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type {
  ApiErrorCode,
  ApiErrorDetail,
  ApiErrorResponse,
} from "@learnchemix/api-contracts";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import type { Response } from "express";
import type { RequestWithId } from "../types/request-with-id";

function mapStatusToErrorCode(status: number): ApiErrorCode {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
    case HttpStatus.UNPROCESSABLE_ENTITY:
      return API_ERROR_CODES.VALIDATION_FAILED;
    case HttpStatus.UNAUTHORIZED:
      return API_ERROR_CODES.UNAUTHENTICATED;
    case HttpStatus.FORBIDDEN:
      return API_ERROR_CODES.FORBIDDEN;
    case HttpStatus.NOT_FOUND:
      return API_ERROR_CODES.NOT_FOUND;
    case HttpStatus.CONFLICT:
      return API_ERROR_CODES.CONFLICT;
    case HttpStatus.TOO_MANY_REQUESTS:
      return API_ERROR_CODES.RATE_LIMITED;
    default:
      return API_ERROR_CODES.INTERNAL_ERROR;
  }
}

function isErrorCode(value: unknown): value is ApiErrorCode {
  return (
    typeof value === "string" &&
    Object.values(API_ERROR_CODES).includes(value as ApiErrorCode)
  );
}

function extractErrorDetails(responseBody: unknown): {
  code?: ApiErrorCode;
  message?: string;
  details: ApiErrorDetail[] | null;
} {
  if (typeof responseBody === "string") {
    return { message: responseBody, details: null };
  }

  if (typeof responseBody !== "object" || responseBody === null) {
    return { details: null };
  }

  const record = responseBody as Record<string, unknown>;
  const code = isErrorCode(record["code"]) ? record["code"] : undefined;
  const rawMessage = record["message"];
  const message =
    typeof rawMessage === "string"
      ? rawMessage
      : Array.isArray(rawMessage)
        ? rawMessage.filter((item): item is string => typeof item === "string").join("; ")
        : undefined;

  const rawDetails = record["details"];
  const details = Array.isArray(rawDetails)
    ? rawDetails.filter(
        (item): item is ApiErrorDetail =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as Record<string, unknown>)["issue"] === "string",
      )
    : null;

  return { code, message, details };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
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
    response.setHeader("x-request-id", requestId);

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const extracted = extractErrorDetails(exception.getResponse());
      const code = extracted.code ?? mapStatusToErrorCode(status);
      const message =
        status >= HttpStatus.INTERNAL_SERVER_ERROR
          ? "Đã xảy ra lỗi hệ thống."
          : (extracted.message ?? exception.message);

      if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
        this.logger.error(
          `[${requestId}] HTTP ${status}: ${exception.message}`,
          exception.stack,
        );
      }

      const body: ApiErrorResponse = {
        error: {
          code,
          message,
          details: extracted.details,
          requestId,
        },
      };
      response.status(status).json(body);
      return;
    }

    const errorMessage =
      exception instanceof Error ? exception.message : String(exception);
    this.logger.error(
      `[${requestId}] Unhandled error: ${errorMessage}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    const body: ApiErrorResponse = {
      error: {
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Đã xảy ra lỗi hệ thống.",
        details: null,
        requestId,
      },
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}

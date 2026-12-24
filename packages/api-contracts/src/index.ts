export * from "./ads-analytics";
export * from "./ai-tutor";
export * from "./auth";
export * from "./experiments";
export * from "./games";
export * from "./groups-realtime";
export * from "./groups-teachers";
export * from "./leaderboard";
export * from "./lessons";
export * from "./monetization";
export * from "./public-support-account";
export * from "./quizzes";
export * from "./support-moderation";

export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "PREMIUM_REQUIRED"
  | "QUOTA_EXCEEDED"
  | "AI_LOCKED_DURING_ACTIVITY"
  | "SESSION_EXPIRED"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiErrorResponse {
  error: {
    code: ApiErrorCode;
    message: string;
    details: ApiErrorDetail[] | null;
    requestId: string;
  };
}

export interface ApiMeta {
  requestId?: string;
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta: ApiMeta;
}

export interface HealthStatusData {
  status: "ok";
  service: "learnchemix-api";
  environment: "development" | "test" | "production";
  timezone: "Asia/Ho_Chi_Minh";
  timestamp: string;
}

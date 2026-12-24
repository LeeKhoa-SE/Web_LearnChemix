import type {
  ApiErrorCode,
  ApiErrorDetail,
  ApiErrorResponse,
  ApiMeta,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";

export type ApiResult<T> =
  | {
      ok: true;
      status: number;
      data: T;
      meta: ApiMeta;
    }
  | {
      ok: false;
      status: number;
      code: ApiErrorCode | "NETWORK_ERROR";
      message: string;
      details: ApiErrorDetail[] | null;
    };

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  accessToken?: string;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
}

function getApiBaseUrl(): string {
  return (
    process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api"
  ).replace(/\/+$/, "");
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | undefined>,
): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${getApiBaseUrl()}${cleanPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && String(value).length > 0) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.accessToken) {
    headers["Authorization"] = `Bearer ${options.accessToken}`;
  }

  try {
    const response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? "GET",
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

    const parsedJson: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const errBody = parsedJson as Partial<ApiErrorResponse> | null;
      return {
        ok: false,
        status: response.status,
        code: errBody?.error?.code ?? "INTERNAL_ERROR",
        message:
          errBody?.error?.message ??
          `Yêu cầu thất bại với mã trạng thái HTTP ${response.status}.`,
        details: errBody?.error?.details ?? null,
      };
    }

    const okBody = parsedJson as ApiSuccessResponse<T>;
    return {
      ok: true,
      status: response.status,
      data: okBody.data,
      meta: okBody.meta ?? {},
    };
  } catch (error: unknown) {
    return {
      ok: false,
      status: 0,
      code: "NETWORK_ERROR",
      message:
        error instanceof Error
          ? `Không thể kết nối tới máy chủ API (${error.message}).`
          : "Không thể kết nối tới máy chủ API.",
      details: null,
    };
  }
}

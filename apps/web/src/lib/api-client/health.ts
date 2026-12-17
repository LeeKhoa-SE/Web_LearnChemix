import type {
  ApiSuccessResponse,
  HealthStatusData,
} from "@learnchemix/api-contracts";

export type HealthCheckResult =
  | {
      ok: true;
      data: HealthStatusData;
      requestId?: string;
    }
  | {
      ok: false;
      message: string;
    };

export async function fetchApiHealth(): Promise<HealthCheckResult> {
  const baseUrl =
    process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api";
  const endpoint = `${baseUrl.replace(/\/$/, "")}/health`;

  try {
    const response = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      return {
        ok: false,
        message: `API phản hồi mã lỗi HTTP ${response.status}.`,
      };
    }

    const body = (await response.json()) as ApiSuccessResponse<HealthStatusData>;
    return {
      ok: true,
      data: body.data,
      requestId: body.meta.requestId,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `Không thể kết nối tới API (${error.message}).`
          : "Không thể kết nối tới API.",
    };
  }
}

import type {
  PublicHighlightsDto,
  SupportContactResponseDto,
} from "@learnchemix/api-contracts";
import type { SupportContactRequest } from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

const API_BASE_URL = (
  process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api"
).replace(/\/+$/, "");

export type PublicHighlightsResult =
  | { ok: true; data: PublicHighlightsDto }
  | { ok: false; message: string };

export async function fetchPublicHighlights(): Promise<PublicHighlightsResult> {
  try {
    const response = await fetch(`${API_BASE_URL}/public/highlights`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return {
        ok: false,
        message: `Không thể tải lộ trình công khai (HTTP ${response.status}).`,
      };
    }
    const payload = (await response.json()) as { data?: PublicHighlightsDto };
    if (!payload.data) {
      return { ok: false, message: "Phản hồi dữ liệu công khai không hợp lệ." };
    }
    return { ok: true, data: payload.data };
  } catch {
    return {
      ok: false,
      message: "Không thể kết nối tới máy chủ để tải lộ trình học.",
    };
  }
}

export function submitSupportContact(
  body: SupportContactRequest,
): Promise<ApiResult<SupportContactResponseDto>> {
  return apiRequest<SupportContactResponseDto>("/support/contact", {
    method: "POST",
    body,
  });
}

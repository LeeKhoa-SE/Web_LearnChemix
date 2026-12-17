import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as healthClient from "@/lib/api-client/health";
import HomePage from "./page";

describe("HomePage (lát cắt 0.1)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hiển thị trạng thái API đang hoạt động khi /api/health thành công", async () => {
    vi.spyOn(healthClient, "fetchApiHealth").mockResolvedValue({
      ok: true,
      data: {
        status: "ok",
        service: "learnchemix-api",
        environment: "test",
        timezone: "Asia/Ho_Chi_Minh",
        timestamp: "2026-12-17T07:00:00.000Z",
      },
      requestId: "req-1",
    });

    render(await HomePage());

    expect(
      screen.getByRole("heading", { name: /Nền tảng học Hóa học/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Đang hoạt động")).toBeInTheDocument();
    expect(screen.getByText("Asia/Ho_Chi_Minh")).toBeInTheDocument();
  });

  it("hiển thị thông báo rõ ràng khi API chưa kết nối", async () => {
    vi.spyOn(healthClient, "fetchApiHealth").mockResolvedValue({
      ok: false,
      message: "Không thể kết nối tới API (ECONNREFUSED).",
    });

    render(await HomePage());

    expect(screen.getByText("Chưa kết nối")).toBeInTheDocument();
    expect(
      screen.getByText("Không thể kết nối tới API (ECONNREFUSED)."),
    ).toBeInTheDocument();
  });
});

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as healthClient from "@/lib/api-client/health";
import * as publicSupportClient from "@/lib/api-client/public-support";
import HomePage from "./page";

describe("HomePage W00 Landing Page (Lát 1.7)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hiển thị hero W00, số liệu thật từ /api/public/highlights và trạng thái hệ thống Đang hoạt động", async () => {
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
    vi.spyOn(publicSupportClient, "fetchPublicHighlights").mockResolvedValue({
      ok: true,
      data: {
        counts: {
          publishedLessons: 5,
          publishedExperiments: 3,
          publishedGameLevels: 2,
          gradesCovered: 5,
        },
        grades: [
          {
            id: "g8",
            code: "GRADE_8",
            name: "Lớp 8",
            displayOrder: 1,
            topics: [
              {
                id: "t1",
                gradeId: "g8",
                gradeCode: "GRADE_8",
                gradeName: "Lớp 8",
                slug: "phan-ung-hoa-hoc",
                title: "Phản ứng hóa học & Bảo toàn khối lượng",
                description: "Chuyên đề trọng tâm Lớp 8.",
                publishedLessonCount: 2,
                publishedExperimentCount: 1,
                publishedGameLevelCount: 1,
              },
            ],
          },
        ],
        generatedAt: "2026-12-17T07:00:00.000Z",
      },
    });

    const { container } = render(await HomePage());

    expect(
      screen.getByRole("heading", { name: /Khám phá Hóa học/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/10 nội dung/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Phản ứng hóa học & Bảo toàn khối lượng/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Trạng thái hệ thống: Đang hoạt động/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Asia\/Ho_Chi_Minh/i)).toBeInTheDocument();
    expect(container.querySelector("[data-ad-slot]")).toBeNull();
  });

  it("hiển thị cảnh báo rõ ràng khi API chưa kết nối", async () => {
    vi.spyOn(healthClient, "fetchApiHealth").mockResolvedValue({
      ok: false,
      message: "Không thể kết nối tới API (ECONNREFUSED).",
    });
    vi.spyOn(publicSupportClient, "fetchPublicHighlights").mockResolvedValue({
      ok: false,
      message: "Không thể tải lộ trình học.",
    });

    render(await HomePage());

    expect(
      screen.getByText(/Trạng thái kết nối máy chủ API: Chưa kết nối/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Không thể kết nối tới API (ECONNREFUSED)."),
    ).toBeInTheDocument();
  });
});

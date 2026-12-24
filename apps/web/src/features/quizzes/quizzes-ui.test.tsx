import * as React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuizLibraryView } from "./quiz-library-view";
import { QuizGenerateView } from "./quiz-generate-view";
import { QuizCreateView } from "./quiz-create-view";
import { QuizPlayView } from "./quiz-play-view";
import { AdminQuestionBankPanel } from "../admin/admin-question-bank-panel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth/supabase-browser", () => ({
  isSupabaseConfigured: () => false,
  getBrowserSupabaseClient: vi.fn(),
}));

describe("Quiz & Admin Question Bank UI — Trạng thái bảo vệ & 0 quảng cáo", () => {
  it("W31 QuizLibraryView hiển thị ForbiddenState khi chưa đăng nhập và không có quảng cáo", async () => {
    const { container } = render(<QuizLibraryView />);
    expect(
      await screen.findByText(/Đăng nhập để sử dụng Bộ Quiz Hóa học/i),
    ).toBeTruthy();
    expect(container.querySelector('[data-ad-slot]')).toBeNull();
  });

  it("W32 QuizGenerateView hiển thị yêu cầu đăng nhập khi là khách", async () => {
    render(<QuizGenerateView />);
    expect(
      await screen.findByText(/Đăng nhập để sinh Bộ Quiz ngẫu nhiên/i),
    ).toBeTruthy();
  });

  it("W33 QuizCreateView hiển thị yêu cầu đăng nhập khi là khách", async () => {
    render(<QuizCreateView />);
    expect(
      await screen.findByText(/Đăng nhập để tự soạn Bộ Quiz/i),
    ).toBeTruthy();
  });

  it("W40* QuizPlayView chặn khách và không chứa bất kỳ slot quảng cáo nào", async () => {
    const { container } = render(
      <QuizPlayView quizId="00000000-0000-4000-8210-000000000001" />,
    );
    expect(await screen.findByText(/Đăng nhập để làm bài Quiz/i)).toBeTruthy();
    expect(container.querySelector('[data-ad-slot]')).toBeNull();
  });

  it("W41* AdminQuestionBankPanel từ chối truy cập khi chưa đăng nhập Admin 2FA", async () => {
    render(<AdminQuestionBankPanel />);
    expect(
      await screen.findByText(/Không có quyền truy cập Ngân hàng câu hỏi/i),
    ).toBeTruthy();
  });
});

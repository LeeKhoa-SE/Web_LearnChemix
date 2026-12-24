import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuizPlayView } from "../quizzes/quiz-play-view";
import { TeacherAssignView } from "./teacher-assign-view";

const { start, fetchDetail, session, searchParamsMock } = vi.hoisted(() => ({
  start: vi.fn(),
  fetchDetail: vi.fn(),
  session: vi.fn(),
  searchParamsMock: vi.fn(() => new URLSearchParams("assignmentId=task-a")),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => searchParamsMock(),
}));
vi.mock("@/lib/auth/supabase-browser", () => ({
  isSupabaseConfigured: () => true,
  getBrowserSupabaseClient: () => ({ auth: { getSession: session } }),
}));
vi.mock("@/lib/api-client/quizzes", () => ({
  startOrResumeQuizAttempt: start,
  fetchQuizAttemptDetail: fetchDetail,
  abandonQuizAttempt: async () => ({ ok: true, data: { abandoned: true, attemptId: "first" } }),
}));
vi.mock("@/lib/api-client/auth", () => ({
  fetchCurrentUser: async () => ({
    ok: true,
    data: { roles: ["TEACHER"], teacherProfile: { verificationStatus: "VERIFIED" } },
  }),
}));
vi.mock("@/lib/api-client/groups-teachers", () => ({
  fetchTeacherClasses: async () => ({
    ok: true, data: [{ id: "b", name: "Lớp B" }, { id: "a", name: "Lớp A" }],
  }),
  fetchTeacherAssignableTargets: async () => ({
    ok: true, data: { quizzes: [], lessons: [], experiments: [], gameLevels: [] },
  }),
}));

afterEach(() => {
  cleanup();
  searchParamsMock.mockReturnValue(new URLSearchParams("assignmentId=task-a"));
  fetchDetail.mockReset();
});

describe("Giữ ngữ cảnh bài được giao", () => {
  const loggedIn = { data: { session: { access_token: "test" } } };
  const attempt = {
    attemptId: "first", quizTitle: "Mol", questions: [],
    expiresAt: "2099-01-01T00:00:00.000Z",
  };

  it("kết thúc sớm không tự mở lượt tiếp theo", async () => {
    session.mockResolvedValue(loggedIn);
    start.mockClear().mockResolvedValue({ ok: true, data: { ...attempt, status: "IN_PROGRESS" } });
    render(<QuizPlayView quizId="quiz" />);
    fireEvent.click(await screen.findByText("Kết thúc sớm"));
    expect(await screen.findByText("Làm lượt mới")).toBeTruthy();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("làm lượt mới giữ mã bài giao", async () => {
    session.mockResolvedValue(loggedIn);
    start.mockResolvedValue({ ok: true, data: { ...attempt, status: "TIMED_OUT" } });
    render(<QuizPlayView quizId="quiz" />);
    fireEvent.click(await screen.findByText("Làm lượt mới"));
    await waitFor(() => expect(start).toHaveBeenLastCalledWith("test", "quiz", "task-a"));
  });

  it("đăng nhập từ đường dẫn bài giao giữ trang đích", async () => {
    session.mockResolvedValueOnce({ data: { session: null } });
    render(<QuizPlayView quizId="quiz" />);
    const login = await screen.findByRole("link", { name: "Đăng nhập" });
    expect(new URL((login as HTMLAnchorElement).href).searchParams.get("next"))
      .toBe("/quizzes/quiz/play?assignmentId=task-a");
  });

  it.each([["a", "a"], ["missing", ""]])("lớp %s không tự chuyển sang lớp B", async (requested, selected) => {
    session.mockResolvedValue(loggedIn);
    render(<TeacherAssignView initialGroupId={requested} />);
    const [group] = await screen.findAllByRole("combobox");
    expect((group as HTMLSelectElement).value).toBe(selected);
  });

  it("mở từ lịch sử (chỉ có attemptId) ở trạng thái SUBMITTED và bấm làm lại vẫn giữ assignmentId", async () => {
    session.mockResolvedValue(loggedIn);
    searchParamsMock.mockReturnValue(new URLSearchParams("attemptId=hist-1"));
    fetchDetail.mockResolvedValue({
      ok: true,
      data: {
        ...attempt,
        attemptId: "hist-1",
        quizId: "quiz",
        assignmentId: "task-a",
        quizSource: "TEACHER_CURATED",
        gradeName: "Lớp 8",
        status: "SUBMITTED",
        correctCount: 4,
        totalQuestions: 5,
        score10: 8,
        xpAwarded: 20,
        xpNote: null,
        review: [],
      },
    });
    start.mockClear().mockResolvedValue({
      ok: true,
      data: { ...attempt, attemptId: "second", assignmentId: "task-a", status: "IN_PROGRESS" },
    });

    render(<QuizPlayView quizId="quiz" />);
    fireEvent.click(await screen.findByRole("button", { name: /Làm lại bộ Quiz này/i }));
    await waitFor(() => expect(start).toHaveBeenLastCalledWith("test", "quiz", "task-a"));
  });

  it("mở từ lịch sử (chỉ có attemptId) ở trạng thái TIMED_OUT và bấm làm lượt mới vẫn giữ assignmentId", async () => {
    session.mockResolvedValue(loggedIn);
    searchParamsMock.mockReturnValue(new URLSearchParams("attemptId=hist-2"));
    fetchDetail.mockResolvedValue({
      ok: true,
      data: {
        ...attempt,
        attemptId: "hist-2",
        quizId: "quiz",
        assignmentId: "task-a",
        status: "TIMED_OUT",
      },
    });
    start.mockClear().mockResolvedValue({
      ok: true,
      data: { ...attempt, attemptId: "third", assignmentId: "task-a", status: "IN_PROGRESS" },
    });

    render(<QuizPlayView quizId="quiz" />);
    fireEvent.click(await screen.findByRole("button", { name: /Làm lượt mới/i }));
    await waitFor(() => expect(start).toHaveBeenLastCalledWith("test", "quiz", "task-a"));
  });
});

"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Flame,
  Gamepad2,
  Play,
  Sparkles,
} from "lucide-react";
import type {
  StudentDashboardDto,
  XpSourceType,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  ProgressBar,
} from "@learnchemix/ui";
import { fetchStudentDashboard } from "@/lib/api-client/leaderboard";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

const SOURCE_LABEL: Record<XpSourceType, string> = {
  LESSON_COMPLETE: "Hoàn thành bài học",
  GAME_SESSION: "Trò chơi mô phỏng",
  QUIZ_ATTEMPT: "Bộ Quiz",
  GROUP_ROOM: "Phòng chơi nhóm",
  STREAK_BONUS: "Thưởng chuỗi học",
  ADMIN_ADJUST: "Điều chỉnh từ Quản trị",
};

/**
 * W01 — Tổng quan học sinh (Dashboard):
 * Hiển thị tổng XP từ sổ cái, chuỗi ngày học, hạng toàn server, tiến độ bài/thí nghiệm/game,
 * lịch sử nhận XP gần đây và gợi ý học tiếp (có đủ trạng thái học sinh mới 0 XP).
 */
export function StudentDashboardView() {
  const [data, setData] = React.useState<StudentDashboardDto | null>(null);
  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");

  const load = React.useCallback(async () => {
    setState("loading");
    if (!isSupabaseConfigured()) {
      setState("unauthenticated");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setState("unauthenticated");
      return;
    }

    const res = await fetchStudentDashboard(token);
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setData(res.data);
    setState("ready");
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") {
    return <LoadingState title="Đang tải tổng quan học tập Hóa học..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để xem Tổng quan học tập & Chuỗi ngày học"
        description="Theo dõi điểm XP tích lũy, chuỗi ngày học liên tiếp, tiến độ bài học, thí nghiệm 2D và thứ hạng trên toàn hệ thống."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/login?next=/dashboard"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Đăng nhập ngay
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-ink)]"
            >
              Tạo tài khoản miễn phí
            </Link>
          </div>
        }
      />
    );
  }

  if (state === "error" || !data) {
    return (
      <ErrorState
        title="Không thể tải trang Tổng quan"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const lessonPct =
    data.totalPublishedLessonsCount > 0
      ? Math.round(
          (data.completedLessonsCount / data.totalPublishedLessonsCount) * 100,
        )
      : 0;
  const gamePct =
    data.totalPublishedGameLevelsCount > 0
      ? Math.round(
          (data.completedGameLevelsCount / data.totalPublishedGameLevelsCount) *
            100,
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Header sạch không đóng hộp chuẩn Figma W01 */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[30px]">
            Hôm nay mình học gì?
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-soft)]">
            Tiếp tục hành trình khám phá Hóa học chuẩn GDPT 2018 với sổ cái XP
            minh bạch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/ai-tutor"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--tint-periwinkle)] px-4 py-2 text-sm font-bold text-[var(--brand-periwinkle)] transition-opacity hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Hỏi Trợ lý AI
          </Link>
          <Link
            href="/lessons"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--brand-coral)] px-5 py-2 text-sm font-extrabold text-white shadow-xs transition-opacity hover:opacity-95"
          >
            Tiếp tục bài học
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Hero Chuỗi học tập tím #5148C9 chuẩn Figma W01 (102:883) */}
      <section className="rounded-[20px] bg-[var(--brand-periwinkle)] p-6 text-white shadow-[var(--shadow-card)] sm:p-7">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-xl space-y-2.5">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--tint-butter)] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-ink)]">
              <Flame className="h-3.5 w-3.5 text-[var(--brand-coral)]" aria-hidden="true" />
              {data.streak.studiedToday
                ? `Chuỗi học tập ${data.streak.currentStreakDays} ngày liên tiếp · Đã giữ hôm nay ✓`
                : `Chuỗi học tập ${data.streak.currentStreakDays} ngày · Học 1 bài để giữ chuỗi`}
            </span>
            <h2 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold sm:text-[28px]">
              Mỗi ngày một khám phá mới
            </h2>
            <p className="text-sm leading-relaxed text-white/85">
              Hoàn thành bài học lý thuyết, thí nghiệm 2D hoặc màn mô phỏng để
              tích lũy XP minh bạch và leo hạng trên bảng xếp hạng tuần.
            </p>
          </div>

          <div className="min-w-[240px] rounded-2xl bg-white/14 p-4 backdrop-blur-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">
              Tiến độ bài học
            </p>
            <p className="mt-1 font-[family-name:var(--font-heading)] text-xl font-extrabold">
              {data.completedLessonsCount} / {data.totalPublishedLessonsCount}{" "}
              bài hoàn thành
            </p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-black/20">
              <div
                className="h-full rounded-full bg-[var(--brand-mint)] transition-all"
                style={{ width: `${lessonPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 4 thẻ KPI nền trắng số lớn màu #5148C9 chuẩn Figma W01 */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Bài học đã hoàn thành
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {data.completedLessonsCount} bài
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--brand-periwinkle)]">
            {lessonPct}% lộ trình hiện có
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Điểm tích lũy
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {data.streak.totalXp.toLocaleString("vi-VN")} XP
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--state-leaf)]">
            Tuần này: +{data.weeklyXp} XP
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Chuỗi học tập
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {data.streak.currentStreakDays} ngày
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--state-leaf)]">
            Kỷ lục: {data.streak.longestStreakDays} ngày
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Hạng toàn server
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {data.globalRankAll ? `#${data.globalRankAll}` : "Chưa xếp"}
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--brand-periwinkle)]">
            {data.completedExperimentsCount} thí nghiệm · {data.weeklyGoalMinutes}p/tuần
          </p>
        </div>
      </div>

      {data.activeQuizAttempt ? (
        <Alert
          variant="warning"
          title={`Bài Quiz đang làm dở: ${data.activeQuizAttempt.quizTitle}`}
        >
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              Trợ lý Hóa học AI đang tạm khóa cho đến khi bạn nộp bài Quiz này.
            </p>
            <Link
              href={`/quizzes/${data.activeQuizAttempt.quizId}/play`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--brand-coral)] px-4 py-2 text-xs font-bold text-white"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Tiếp tục bài Quiz
            </Link>
          </div>
        </Alert>
      ) : null}

      {data.dueAssignments && data.dueAssignments.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="text-base">
                Bài tập được Giáo viên giao ({data.dueAssignments.length})
              </CardTitle>
              <CardDescription>
                Hoàn thành đúng hạn để điểm được ghi nhận tự động vào bảng điểm lớp.
              </CardDescription>
            </div>
            <Link
              href="/groups"
              className="text-xs font-bold text-[var(--brand-periwinkle)] hover:underline"
            >
              Xem tất cả
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.dueAssignments.map((item) => (
              <div
                key={item.assignmentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--text-ink)]">
                    {item.title}
                  </p>
                  <p className="text-xs text-[var(--text-soft)]">
                    {item.groupName}
                    {item.dueAt
                      ? ` · Hạn ${new Date(item.dueAt).toLocaleString("vi-VN")}`
                      : ""}
                  </p>
                </div>
                <Link
                  href={item.targetHref}
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-[var(--brand-periwinkle)] px-3 py-1.5 text-xs font-bold text-white"
                >
                  Làm bài
                </Link>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {data.activeGameSession ? (
        <Alert
          variant="warning"
          title={`Phiên chơi đang mở: ${data.activeGameSession.levelTitle}`}
        >
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              Bạn đang dừng ở Bước {data.activeGameSession.currentStepOrder} /{" "}
              {data.activeGameSession.totalSteps}.
            </p>
            <Link
              href={`/games/${data.activeGameSession.gameLevelId}/play`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-xs font-bold text-white"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Tiếp tục phiên chơi
            </Link>
          </div>
        </Alert>
      ) : null}

      {/* Tiến độ & Gợi ý học tiếp */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle>Tiến độ học tập &amp; thực hành</CardTitle>
              <CardDescription>
                Hoàn thành bài học lý thuyết và màn mô phỏng thí nghiệm để tích lũy
                XP.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ProgressBar
                value={lessonPct}
                label={`Bài học lý thuyết (${data.completedLessonsCount}/${data.totalPublishedLessonsCount})`}
                showValue
                tone="periwinkle"
              />
              <ProgressBar
                value={gamePct}
                label={`Màn chơi mô phỏng (${data.completedGameLevelsCount}/${data.totalPublishedGameLevelsCount})`}
                showValue
                tone="mint"
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {data.recommendedLesson ? (
              <Card className="flex flex-col justify-between">
                <CardHeader>
                  <Badge variant="periwinkle">
                    <BookOpen className="mr-1 h-3 w-3" aria-hidden="true" />
                    Bài học gợi ý · {data.recommendedLesson.gradeName}
                  </Badge>
                  <CardTitle className="mt-2 text-base">
                    {data.recommendedLesson.title}
                  </CardTitle>
                  <CardDescription>
                    Hoàn thành để nhận +{data.recommendedLesson.xpReward} XP.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Link
                    href={`/lessons/${data.recommendedLesson.slug}`}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
                  >
                    Học bài này
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            ) : null}

            {data.recommendedGame ? (
              <Card className="flex flex-col justify-between">
                <CardHeader>
                  <Badge variant="mint">
                    <Gamepad2 className="mr-1 h-3 w-3" aria-hidden="true" />
                    Game gợi ý · {data.recommendedGame.gradeName}
                  </Badge>
                  <CardTitle className="mt-2 text-base">
                    {data.recommendedGame.title}
                  </CardTitle>
                  <CardDescription>
                    Thực hành kéo-thả &amp; nhận tới 3 sao.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Link
                    href={`/games/${data.recommendedGame.id}/play`}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]"
                  >
                    Chơi mô phỏng ngay
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>

        {/* Lịch sử sổ cái XP gần đây */}
        <div className="lg:col-span-5">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Sổ cái XP gần đây</CardTitle>
              <CardDescription>
                Lịch sử cộng/điều chỉnh XP không thể sửa xóa (Bất biến 4).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.recentXpTransactions.length === 0 ? (
                <EmptyState
                  title="Bạn chưa có giao dịch XP nào"
                  description="Hãy hoàn thành bài học hoặc màn chơi mô phỏng đầu tiên để bắt đầu tích lũy XP và chuỗi ngày học!"
                  action={
                    <Link
                      href="/lessons"
                      className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
                    >
                      Khám phá Thư viện bài học
                    </Link>
                  }
                />
              ) : (
                <ul className="space-y-2.5">
                  {data.recentXpTransactions.map((tx) => (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[var(--text-ink)]">
                          {SOURCE_LABEL[tx.sourceType]}
                        </p>
                        <p className="truncate text-xs text-[var(--text-soft)]">
                          {tx.note ?? tx.sourceType}
                        </p>
                      </div>
                      <Badge variant={tx.xpDelta > 0 ? "mint" : "danger"}>
                        {tx.xpDelta > 0 ? `+${tx.xpDelta}` : tx.xpDelta} XP
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  QuizAttemptDetailDto,
  QuizOptionKey,
  QuizSubmitResultDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  LoadingState,
  ProgressBar,
} from "@learnchemix/ui";
import {
  abandonQuizAttempt,
  fetchQuizAttemptDetail,
  startOrResumeQuizAttempt,
  submitQuizAttempt,
} from "@/lib/api-client/quizzes";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import {
  DIFFICULTY_LABELS,
  QUIZ_SOURCE_LABELS,
  formatRemainingTime,
} from "./quiz-labels";

interface QuizPlayViewProps {
  quizId: string;
}

function getDraftStorageKey(attemptId: string): string {
  return `learnchemix_quiz_draft_${attemptId}`;
}

/**
 * W40* (QD-18) — Phòng làm bài & Kết quả chữa bài Quiz.
 * - Tuyệt đối KHÔNG hiển thị quảng cáo (Bất biến 7, QD-23).
 * - Không bao giờ nhận/hiển thị đáp án đúng trước khi nộp (Bất biến 1 & 2).
 * - Khóa AI Tutor toàn hệ thống trong khi IN_PROGRESS (QD-06, QD-07).
 * - Đếm ngược đồng bộ theo `expiresAt` của server; kết quả dùng biểu tượng + nhãn văn bản (WCAG AA).
 */
export function QuizPlayView({ quizId }: QuizPlayViewProps) {
  const searchParams = useSearchParams();
  const attemptIdFromQuery = searchParams.get("attemptId");
  const assignmentIdFromQuery = searchParams.get("assignmentId") ?? undefined;

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState<QuizAttemptDetailDto | null>(
    null,
  );
  const [submitMeta, setSubmitMeta] = React.useState<{
    streakBonusAwarded: number;
    totalXpAfter: number;
    xpCappedDaily: boolean;
  } | null>(null);

  const [selectedAnswers, setSelectedAnswers] = React.useState<
    Record<string, QuizOptionKey>
  >({});
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [nowMs, setNowMs] = React.useState(() => Date.now());

  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const loadAttempt = React.useCallback(async (existingId = attemptIdFromQuery) => {
    setViewState("loading");
    setActionError(null);
    if (!isSupabaseConfigured()) {
      setViewState("unauthenticated");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setViewState("unauthenticated");
      return;
    }
    setAccessToken(token);

    const res = existingId
      ? await fetchQuizAttemptDetail(token, existingId)
      : await startOrResumeQuizAttempt(token, quizId, assignmentIdFromQuery);

    if (!res.ok) {
      if (res.status === 401) {
        setViewState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setViewState("error");
      return;
    }

    setAttempt(res.data);
    if (res.data.status === "IN_PROGRESS" && typeof window !== "undefined") {
      try {
        const saved = window.sessionStorage.getItem(
          getDraftStorageKey(res.data.attemptId),
        );
        if (saved) {
          const parsed = JSON.parse(saved) as Record<string, QuizOptionKey>;
          setSelectedAnswers(parsed);
        }
      } catch {
        // Bỏ qua nếu sessionStorage lỗi
      }
    }
    setViewState("ready");
  }, [quizId, attemptIdFromQuery, assignmentIdFromQuery]);

  React.useEffect(() => {
    void loadAttempt();
  }, [loadAttempt]);

  React.useEffect(() => {
    if (!attempt || attempt.status !== "IN_PROGRESS") return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [attempt]);

  const handleSelectOption = (questionId: string, key: QuizOptionKey) => {
    setSelectedAnswers((prev) => {
      const next = { ...prev, [questionId]: key };
      if (attempt && typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            getDraftStorageKey(attempt.attemptId),
            JSON.stringify(next),
          );
        } catch {
          // Không chặn thao tác làm bài
        }
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!accessToken || !attempt) return;
    setSubmitting(true);
    setActionError(null);

    const answers = Object.entries(selectedAnswers).map(
      ([quizQuestionId, selectedOptionKey]) => ({
        quizQuestionId,
        selectedOptionKey,
      }),
    );

    const res = await submitQuizAttempt(accessToken, attempt.attemptId, {
      answers,
    });
    setSubmitting(false);

    if (!res.ok) {
      setActionError(res.message);
      if (res.code === "SESSION_EXPIRED") {
        void loadAttempt(attempt.attemptId);
      }
      return;
    }

    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(getDraftStorageKey(attempt.attemptId));
      } catch {
        // Bỏ qua
      }
    }

    const result: QuizSubmitResultDto = res.data;
    setAttempt(result);
    setSubmitMeta({
      streakBonusAwarded: result.streakBonusAwarded,
      totalXpAfter: result.totalXpAfter,
      xpCappedDaily: result.xpCappedDaily,
    });
  };

  const handleAbandon = async () => {
    if (!accessToken || !attempt) return;
    setSubmitting(true);
    setActionError(null);
    const res = await abandonQuizAttempt(accessToken, attempt.attemptId);
    setSubmitting(false);
    if (!res.ok) {
      setActionError(res.message);
      return;
    }
    setAttempt({ ...attempt, status: "TIMED_OUT", questions: null });
    try {
      window.sessionStorage.removeItem(getDraftStorageKey(attempt.attemptId));
    } catch {
      // Trình duyệt có thể chặn lưu trữ. Lượt trên máy chủ đã kết thúc.
    }
  };

  const handleRestart = async () => {
    if (!accessToken) return;
    setViewState("loading");
    setSelectedAnswers({});
    setActiveIndex(0);
    setSubmitMeta(null);
    setActionError(null);
    setNowMs(Date.now());
    const effectiveAssignmentId = attempt?.assignmentId ?? assignmentIdFromQuery;
    const res = await startOrResumeQuizAttempt(
      accessToken,
      quizId,
      effectiveAssignmentId,
    );
    if (!res.ok) {
      setErrorMessage(res.message);
      setViewState("error");
      return;
    }
    setAttempt(res.data);
    setViewState("ready");
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang chuẩn bị phòng làm bài Quiz..." />;
  }
  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để làm bài Quiz"
        description="Vui lòng đăng nhập để bắt đầu lượt làm bài và lưu điểm trên hệ thống."
        action={
          <Link
            href={{
              pathname: "/login",
              query: { next: `/quizzes/${encodeURIComponent(quizId)}/play${searchParams.size ? `?${searchParams.toString()}` : ""}` },
            }}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập
          </Link>
        }
      />
    );
  }
  if (viewState === "error" || !attempt) {
    return (
      <ErrorState
        title="Không thể mở lượt làm bài Quiz"
        description={errorMessage || "Vui lòng thử lại sau."}
        onRetry={() => void loadAttempt()}
      />
    );
  }

  // ==================== CHẾ ĐỘ HẾT GIỜ / ĐÃ KẾT THÚC SỚM ====================
  if (attempt.status === "TIMED_OUT") {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card>
          <CardHeader>
            <Badge variant="neutral">Hết giờ / Đã kết thúc</Badge>
            <CardTitle className="mt-2 text-xl">{attempt.quizTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[var(--text-soft)]">
              Lượt này đã kết thúc. Bạn có thể dùng lại Trợ lý Hóa học AI nếu
              không còn lượt Quiz hoặc game nào đang diễn ra.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="primary" onClick={() => void handleRestart()}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Làm lượt mới
              </Button>
              <Link
                href="/quizzes"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-bold text-[var(--text-ink)]"
              >
                Quay lại Thư viện Quiz
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ==================== CHẾ ĐỘ KẾT QUẢ & CHỮA BÀI (SUBMITTED) ====================
  if (attempt.status === "SUBMITTED") {
    const reviewList = attempt.review ?? [];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/quizzes"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại Thư viện Quiz
          </Link>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleRestart()}
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Làm lại bộ Quiz này
          </Button>
        </div>

        {/* Thẻ tổng kết điểm & XP */}
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 pt-6 md:grid-cols-3">
            <div className="md:col-span-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="mint">Đã chấm điểm server</Badge>
                <Badge variant="periwinkle">{attempt.gradeName}</Badge>
                <Badge variant="neutral">
                  {QUIZ_SOURCE_LABELS[attempt.quizSource]}
                </Badge>
              </div>
              <h1 className="mt-2 text-2xl font-extrabold text-[var(--text-ink)]">
                {attempt.quizTitle}
              </h1>
              {attempt.xpNote ? (
                <p className="mt-2 text-sm text-[var(--text-soft)]">
                  {attempt.xpNote}
                </p>
              ) : null}
              {submitMeta && submitMeta.streakBonusAwarded > 0 ? (
                <p className="mt-1 text-xs font-bold text-[var(--brand-mint)]">
                  + Thưởng duy trì chuỗi học: +{submitMeta.streakBonusAwarded} XP!
                </p>
              ) : null}
            </div>

            <div className="flex flex-col items-start justify-center rounded-2xl bg-[var(--bg-canvas)] p-4 md:items-end">
              <p className="text-xs font-bold uppercase text-[var(--text-soft)]">
                Điểm số (thang 10)
              </p>
              <p className="text-3xl font-extrabold text-[var(--brand-periwinkle)]">
                {attempt.score10.toFixed(2)} / 10
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge variant="mint">
                  Đúng {attempt.correctCount}/{attempt.totalQuestions} câu
                </Badge>
                <Badge variant="sun">
                  <Sparkles className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                  +{attempt.xpAwarded} XP
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Chữa bài chi tiết từng câu (hoặc thông báo ẩn đáp án trước hạn — show_answers_after_due) */}
        {attempt.answersHiddenUntilDueAt ? (
          <Alert
            variant="info"
            title="Đáp án chi tiết sẽ mở sau thời hạn nộp bài"
          >
            Giáo viên đã bật chế độ chỉ hiện đáp án sau hạn nộp (
            <strong>
              {new Date(attempt.answersHiddenUntilDueAt).toLocaleString("vi-VN")}
            </strong>
            ). Điểm số của bạn đã được ghi nhận vào bảng điểm lớp.
          </Alert>
        ) : (
        <div className="space-y-4">
          <h2 className="text-lg font-extrabold text-[var(--text-ink)]">
            Chi tiết chấm chữa ({reviewList.length} câu)
          </h2>

          {reviewList.map((item) => (
            <Card key={item.quizQuestionId}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="periwinkle">Câu {item.orderIndex}</Badge>
                    <Badge variant="neutral">
                      {DIFFICULTY_LABELS[item.difficulty]}
                    </Badge>
                  </div>
                  {item.isCorrect ? (
                    <Badge variant="mint">
                      <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                      Chính xác
                    </Badge>
                  ) : (
                    <Badge variant="danger">
                      <XCircle className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                      {item.selectedOptionKey ? "Chưa đúng" : "Chưa trả lời"}
                    </Badge>
                  )}
                </div>
                <CardTitle className="mt-2 text-base font-bold leading-relaxed">
                  {item.promptMarkdown}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {item.options.map((opt) => {
                    const isPicked = item.selectedOptionKey === opt.optionKey;
                    const isRight = opt.isCorrect;
                    let cls =
                      "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm";
                    if (isRight) {
                      cls =
                        "rounded-xl border-2 border-[var(--state-leaf)] bg-[var(--tint-mint)] px-3.5 py-2.5 text-sm font-bold text-[var(--text-ink)]";
                    } else if (isPicked && !isRight) {
                      cls =
                        "rounded-xl border-2 border-[var(--state-danger)] bg-[var(--tint-danger)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-ink)]";
                    }
                    return (
                      <div key={opt.optionKey} className={cls}>
                        <div className="flex items-start justify-between gap-2">
                          <span>
                            <strong>{opt.optionKey}.</strong> {opt.contentText}
                          </span>
                          {isRight ? (
                            <span className="shrink-0 text-xs font-extrabold text-[#166534]">
                              Đáp án đúng
                            </span>
                          ) : isPicked ? (
                            <span className="shrink-0 text-xs font-extrabold text-[var(--state-danger)]">
                              Bạn chọn
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {item.explanationMarkdown ? (
                  <div className="rounded-xl bg-[var(--bg-canvas)] p-3.5 text-sm text-[var(--text-ink)]">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--brand-periwinkle)]">
                      Giải thích chi tiết
                    </p>
                    <p className="mt-1 leading-relaxed">
                      {item.explanationMarkdown}
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
        )}
      </div>
    );
  }

  // ==================== CHẾ ĐỘ ĐANG LÀM BÀI (IN_PROGRESS) ====================
  const questions = attempt.questions ?? [];
  const currentQ = questions[activeIndex] ?? questions[0];
  const answeredCount = Object.keys(selectedAnswers).length;
  const progressPct =
    questions.length > 0
      ? Math.round((answeredCount / questions.length) * 100)
      : 0;
  const remainingText = formatRemainingTime(attempt.expiresAt, nowMs);

  return (
    <div className="space-y-5">
      {/* Thanh thông tin phòng thi & cảnh báo khóa AI (0 quảng cáo — QD-23) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="periwinkle">{attempt.gradeName}</Badge>
            <Badge variant="sun">
              <Lock className="mr-1 inline h-3 w-3" aria-hidden="true" />
              AI Tutor đang tạm khóa
            </Badge>
          </div>
          <h1 className="mt-1 truncate text-lg font-extrabold text-[var(--text-ink)]">
            {attempt.quizTitle}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--tint-butter)] px-3.5 py-2 text-sm font-extrabold text-[#8A5600]"
            aria-label="Thời gian còn lại"
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>{remainingText}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() => void handleAbandon()}
          >
            Kết thúc sớm
          </Button>
        </div>
      </div>

      {actionError ? <Alert variant="danger">{actionError}</Alert> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cột trái: Câu hỏi hiện tại */}
        <div className="space-y-4 lg:col-span-8">
          {currentQ ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="periwinkle">
                    Câu {currentQ.orderIndex} / {questions.length}
                  </Badge>
                  <Badge variant="neutral">
                    {DIFFICULTY_LABELS[currentQ.difficulty]}
                  </Badge>
                </div>
                <CardTitle className="mt-3 text-lg font-bold leading-relaxed text-[var(--text-ink)]">
                  {currentQ.promptMarkdown}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {currentQ.options.map((opt) => {
                  const selected = selectedAnswers[currentQ.id] === opt.optionKey;
                  return (
                    <button
                      key={opt.optionKey}
                      type="button"
                      onClick={() => handleSelectOption(currentQ.id, opt.optionKey)}
                      aria-pressed={selected}
                      className={
                        selected
                          ? "flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-4 py-3 text-left text-sm font-bold text-[var(--text-ink)]"
                          : "flex min-h-[52px] w-full cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                      }
                    >
                      <span
                        className={
                          selected
                            ? "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--brand-periwinkle)] text-xs font-extrabold text-white"
                            : "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-canvas)] text-xs font-extrabold text-[var(--text-soft)]"
                        }
                      >
                        {opt.optionKey}
                      </span>
                      <span className="flex-1">{opt.contentText}</span>
                    </button>
                  );
                })}

                <div className="flex items-center justify-between gap-3 pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={activeIndex <= 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                  >
                    Câu trước
                  </Button>
                  {activeIndex < questions.length - 1 ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() =>
                        setActiveIndex((i) => Math.min(questions.length - 1, i + 1))
                      }
                    >
                      Câu tiếp theo
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={submitting}
                      onClick={() => void handleSubmit()}
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {submitting ? "Đang chấm bài..." : "Nộp bài ngay"}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Cột phải: Bảng điều hướng câu & Nộp bài */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Tiến độ ({answeredCount}/{questions.length} câu đã chọn)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ProgressBar value={progressPct} tone="periwinkle" showValue />

              <div className="grid grid-cols-5 gap-2">
                {questions.map((q, idx) => {
                  const isCurrent = idx === activeIndex;
                  const isAnswered = Boolean(selectedAnswers[q.id]);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`Chuyển tới câu ${q.orderIndex}`}
                      className={
                        isCurrent
                          ? "min-h-[44px] cursor-pointer rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--brand-periwinkle)] text-xs font-extrabold text-white"
                          : isAnswered
                            ? "min-h-[44px] cursor-pointer rounded-xl border border-[var(--brand-mint)] bg-[var(--tint-mint)] text-xs font-extrabold text-[#166534]"
                            : "min-h-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)]"
                      }
                    >
                      {q.orderIndex}
                    </button>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="primary"
                className="w-full"
                disabled={submitting}
                onClick={() => void handleSubmit()}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {submitting
                  ? "Đang nộp bài & chấm server..."
                  : `Nộp bài (${answeredCount}/${questions.length})`}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

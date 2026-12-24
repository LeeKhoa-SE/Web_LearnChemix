"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Lock, Shuffle, Sparkles } from "lucide-react";
import type {
  BankAvailabilityDto,
  GradeDto,
  QuizDifficultyFilter,
  QuizQuotasDto,
  TopicDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
} from "@learnchemix/ui";
import { fetchGrades } from "@/lib/api-client/auth";
import { fetchTopics } from "@/lib/api-client/lessons";
import {
  fetchBankAvailability,
  fetchQuizQuotas,
  generateRandomQuiz,
} from "@/lib/api-client/quizzes";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import { DIFFICULTY_FILTER_LABELS } from "./quiz-labels";

const DIFFICULTY_OPTIONS: readonly QuizDifficultyFilter[] = [
  "MIXED",
  "RECOGNITION",
  "UNDERSTANDING",
  "APPLICATION",
  "HIGH_APPLICATION",
];

/**
 * W32 — Tạo Bộ Quiz Ngẫu nhiên.
 * - Hiển thị số câu khả dụng thật từ ngân hàng (không lặp câu).
 * - Khóa mức HIGH_APPLICATION và giới hạn 20 câu cho gói Free (QD-21).
 * - Hiển thị hạn mức tuần còn lại và quy tắc thưởng tối đa +35 XP (QD-19).
 */
export function QuizGenerateView() {
  const router = useRouter();
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [topics, setTopics] = React.useState<TopicDto[]>([]);
  const [quotas, setQuotas] = React.useState<QuizQuotasDto | null>(null);
  const [availability, setAvailability] =
    React.useState<BankAvailabilityDto | null>(null);

  const [title, setTitle] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [selectedTopicIds, setSelectedTopicIds] = React.useState<string[]>([]);
  const [difficultyFilter, setDifficultyFilter] =
    React.useState<QuizDifficultyFilter>("MIXED");
  const [questionCount, setQuestionCount] = React.useState(5);
  const [timeLimitMinutes, setTimeLimitMinutes] = React.useState<number>(15);

  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const loadInitial = React.useCallback(async () => {
    setViewState("loading");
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

    const [gradesRes, topicsRes, quotasRes] = await Promise.all([
      fetchGrades(),
      fetchTopics(),
      fetchQuizQuotas(token),
    ]);

    if (!quotasRes.ok) {
      if (quotasRes.status === 401) {
        setViewState("unauthenticated");
        return;
      }
      setErrorMessage(quotasRes.message);
      setViewState("error");
      return;
    }

    if (gradesRes.ok) {
      setGrades(gradesRes.data);
      if (gradesRes.data[0]) {
        setGradeId(gradesRes.data[0].id);
      }
    }
    if (topicsRes.ok) setTopics(topicsRes.data);
    setQuotas(quotasRes.data);
    setViewState("ready");
  }, []);

  React.useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  React.useEffect(() => {
    if (!accessToken || !gradeId) return;
    let active = true;
    void fetchBankAvailability(accessToken, {
      gradeId,
      topicIds: selectedTopicIds,
      difficultyFilter,
    }).then((res) => {
      if (active && res.ok) {
        setAvailability(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [accessToken, gradeId, selectedTopicIds, difficultyFilter]);

  const gradeTopics = React.useMemo(
    () => topics.filter((t) => t.gradeId === gradeId),
    [topics, gradeId],
  );

  const toggleTopic = (topicId: string) => {
    setSelectedTopicIds((prev) =>
      prev.includes(topicId)
        ? prev.filter((id) => id !== topicId)
        : [...prev, topicId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !gradeId) return;

    setSubmitting(true);
    setSubmitError(null);
    const res = await generateRandomQuiz(accessToken, {
      title: title.trim() || undefined,
      gradeId,
      topicIds: selectedTopicIds,
      difficultyFilter,
      questionCount,
      timeLimitMinutes,
    });
    setSubmitting(false);

    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }

    router.push(`/quizzes/${res.data.id}/play`);
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải cấu hình sinh Quiz ngẫu nhiên..." />;
  }
  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để sinh Bộ Quiz ngẫu nhiên"
        description="Vui lòng đăng nhập để chọn chuyên đề và tạo bộ Quiz luyện tập."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập
          </Link>
        }
      />
    );
  }
  if (viewState === "error") {
    return (
      <ErrorState
        title="Không thể tải trang sinh Quiz"
        description={errorMessage}
        onRetry={() => void loadInitial()}
      />
    );
  }

  const maxQuestions = quotas?.maxQuestionsPerRandomQuiz ?? 20;
  const canUseHighApp = quotas?.canUseHighDifficultyQuiz ?? false;
  const quotaReached =
    quotas !== null &&
    quotas.maxRandomQuizzesPerWeek !== -1 &&
    quotas.randomQuizzesUsedThisWeek >= quotas.maxRandomQuizzesPerWeek;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/quizzes"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại Thư viện Quiz
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-[var(--text-ink)] sm:text-3xl">
            Sinh Bộ Quiz Ngẫu nhiên
          </h1>
          <p className="mt-1 text-sm text-[var(--text-soft)]">
            Chọn khối lớp, chuyên đề và mức độ để hệ thống rút câu hỏi đã kiểm duyệt
            chuẩn GDPT 2018 (không lặp câu).
          </p>
        </div>
      </div>

      {quotaReached && quotas ? (
        <Alert variant="warning" title="Đã hết hạn mức tạo Quiz ngẫu nhiên tuần này">
          Bạn đã dùng {quotas.randomQuizzesUsedThisWeek}/{quotas.maxRandomQuizzesPerWeek}{" "}
          lượt trong tuần {quotas.weekPeriodKey}. Bạn vẫn có thể ôn lại các bộ Quiz cũ
          hoặc làm các bộ Quiz công khai trong thư viện.
        </Alert>
      ) : null}

      {submitError ? <Alert variant="danger">{submitError}</Alert> : null}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="space-y-5 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>1. Phạm vi kiến thức</CardTitle>
              <CardDescription>
                Chọn khối lớp (Lớp 8–12) và chuyên đề muốn ôn tập. Bỏ trống chuyên đề
                để rút câu toàn khối lớp.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="Tên bộ Quiz (không bắt buộc)" id="quiz-gen-title">
                <Input
                  id="quiz-gen-title"
                  placeholder="VD: Luyện tập Mol khí 24,79 L/mol Lớp 8"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </FormField>

              <FormField label="Khối lớp" id="quiz-gen-grade" required>
                <Select
                  id="quiz-gen-grade"
                  value={gradeId}
                  onChange={(e) => {
                    setGradeId(e.target.value);
                    setSelectedTopicIds([]);
                  }}
                >
                  {grades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.level})
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="space-y-2">
                <p className="text-xs font-bold text-[var(--text-ink)]">
                  Chuyên đề thuộc khối lớp ({selectedTopicIds.length} đã chọn)
                </p>
                {gradeTopics.length === 0 ? (
                  <p className="text-xs text-[var(--text-soft)]">
                    Chưa có chuyên đề nào cho khối lớp này.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {gradeTopics.map((t) => {
                      const active = selectedTopicIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleTopic(t.id)}
                          className={
                            active
                              ? "min-h-[44px] cursor-pointer rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3.5 py-2 text-left text-xs font-bold text-[var(--brand-periwinkle)]"
                              : "min-h-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-left text-xs font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                          }
                        >
                          {t.title}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>2. Mức độ &amp; Số lượng câu hỏi</CardTitle>
              <CardDescription>
                Gói Miễn phí hỗ trợ tối đa {maxQuestions} câu/đề và các mức Nhận biết → Vận dụng.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const locked = opt === "HIGH_APPLICATION" && !canUseHighApp;
                  const active = difficultyFilter === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={locked}
                      onClick={() => setDifficultyFilter(opt)}
                      className={
                        locked
                          ? "flex min-h-[44px] cursor-not-allowed items-center justify-between rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-soft)] opacity-75"
                          : active
                            ? "flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3.5 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
                            : "flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                      }
                    >
                      <span>{DIFFICULTY_FILTER_LABELS[opt]}</span>
                      {locked ? (
                        <Badge variant="sun">
                          <Lock className="mr-1 inline h-3 w-3" aria-hidden="true" />
                          Premium
                        </Badge>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  label={`Số câu hỏi (1 – ${maxQuestions})`}
                  id="quiz-gen-count"
                  required
                >
                  <Input
                    id="quiz-gen-count"
                    type="number"
                    min={1}
                    max={maxQuestions}
                    value={questionCount}
                    onChange={(e) =>
                      setQuestionCount(Math.max(1, Number(e.target.value) || 1))
                    }
                  />
                </FormField>

                <FormField label="Thời gian làm bài (phút)" id="quiz-gen-time">
                  <Select
                    id="quiz-gen-time"
                    value={String(timeLimitMinutes)}
                    onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                  >
                    <option value="10">10 phút</option>
                    <option value="15">15 phút</option>
                    <option value="30">30 phút</option>
                    <option value="45">45 phút</option>
                    <option value="60">60 phút</option>
                  </Select>
                </FormField>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Cột phải tóm tắt khả dụng & nút tạo */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Tóm tắt Bộ Quiz</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="rounded-xl bg-[var(--bg-canvas)] p-3.5">
                <p className="text-xs font-bold text-[var(--text-soft)]">
                  Câu hỏi khả dụng trong ngân hàng
                </p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--brand-periwinkle)]">
                  {availability ? availability.availableCount : "—"} câu
                </p>
                {availability && availability.availableCount < questionCount ? (
                  <p className="mt-1 text-xs font-semibold text-[var(--state-danger)]">
                    Hiện chỉ có {availability.availableCount} câu phù hợp. Hãy giảm số
                    câu hoặc mở rộng chuyên đề.
                  </p>
                ) : null}
              </div>

              <div className="space-y-2 text-xs text-[var(--text-soft)]">
                <p className="flex items-center gap-1.5 font-semibold text-[var(--text-ink)]">
                  <Sparkles className="h-4 w-4 text-[var(--state-sun)]" aria-hidden="true" />
                  Thưởng tối đa +35 XP (3 lượt/ngày)
                </p>
                <p className="flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-[var(--brand-coral)]" aria-hidden="true" />
                  Trợ lý AI tự động khóa trong suốt thời gian làm bài (QD-07).
                </p>
              </div>

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={
                  submitting ||
                  quotaReached ||
                  !gradeId ||
                  (availability !== null &&
                    availability.availableCount < questionCount)
                }
              >
                <Shuffle className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Đang sinh bộ Quiz..." : "Tạo & Bắt đầu làm bài"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}

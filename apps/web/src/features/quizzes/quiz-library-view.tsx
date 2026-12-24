"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Lock,
  Play,
  Plus,
  Shuffle,
  Sparkles,
} from "lucide-react";
import type {
  ActiveQuizAttemptSummaryDto,
  GradeDto,
  QuizAttemptSummaryDto,
  QuizListItemDto,
  QuizQuotasDto,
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
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  ProgressBar,
  Select,
  Tabs,
} from "@learnchemix/ui";
import { fetchGrades } from "@/lib/api-client/auth";
import {
  archiveQuiz,
  cloneQuiz,
  fetchActiveQuizAttempt,
  fetchMyQuizAttempts,
  fetchQuizQuotas,
  fetchQuizzes,
} from "@/lib/api-client/quizzes";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import {
  ATTEMPT_STATUS_LABELS,
  QUIZ_SOURCE_LABELS,
  QUIZ_STATUS_LABELS,
  QUIZ_VISIBILITY_LABELS,
} from "./quiz-labels";

type LibraryTab = "mine" | "public" | "history";

/**
 * W31 — Thư viện & Quản lý Bộ Quiz.
 * - Hiển thị thanh hạn mức tuần (RANDOM_QUIZ_WEEKLY), hạn mức bộ tự tạo & hạn mức XP Quiz ngày (QD-19, QD-21).
 * - Nút Nhân bản cho bộ Quiz đã khóa chỉnh sửa sau khi có lượt làm (QD-13).
 * - Không quảng cáo (QD-23).
 */
export function QuizLibraryView() {
  const router = useRouter();
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<LibraryTab>("mine");
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [gradeFilter, setGradeFilter] = React.useState("");
  const [search, setSearch] = React.useState("");

  const [quotas, setQuotas] = React.useState<QuizQuotasDto | null>(null);
  const [activeAttempt, setActiveAttempt] =
    React.useState<ActiveQuizAttemptSummaryDto | null>(null);
  const [quizzes, setQuizzes] = React.useState<QuizListItemDto[]>([]);
  const [attempts, setAttempts] = React.useState<QuizAttemptSummaryDto[]>([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [actionNotice, setActionNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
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

    const [gradesRes, quotasRes, activeRes] = await Promise.all([
      fetchGrades(),
      fetchQuizQuotas(token),
      fetchActiveQuizAttempt(token),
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

    if (gradesRes.ok) setGrades(gradesRes.data);
    setQuotas(quotasRes.data);
    if (activeRes.ok) setActiveAttempt(activeRes.data);

    if (tab === "history") {
      const histRes = await fetchMyQuizAttempts(token, page, 12);
      if (!histRes.ok) {
        setErrorMessage(histRes.message);
        setViewState("error");
        return;
      }
      setAttempts(histRes.data);
      setTotalPages(histRes.meta?.totalPages ?? 1);
    } else {
      const listRes = await fetchQuizzes(token, {
        scope: tab,
        page,
        limit: 12,
        gradeId: gradeFilter || undefined,
        search: search.trim() || undefined,
      });
      if (!listRes.ok) {
        setErrorMessage(listRes.message);
        setViewState("error");
        return;
      }
      setQuizzes(listRes.data);
      setTotalPages(listRes.meta?.totalPages ?? 1);
    }

    setViewState("ready");
  }, [tab, page, gradeFilter, search]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleClone = async (quizId: string) => {
    if (!accessToken) return;
    setBusyId(quizId);
    setActionNotice(null);
    const res = await cloneQuiz(accessToken, quizId);
    setBusyId(null);
    if (!res.ok) {
      setActionNotice({ variant: "danger", text: res.message });
      return;
    }
    setActionNotice({
      variant: "success",
      text: `Đã nhân bản thành "${res.data.title}". Đang mở trang chỉnh sửa...`,
    });
    router.push(`/quizzes/create?editId=${res.data.id}`);
  };

  const handleArchive = async (quizId: string, title: string) => {
    if (!accessToken) return;
    setBusyId(quizId);
    setActionNotice(null);
    const res = await archiveQuiz(accessToken, quizId);
    setBusyId(null);
    if (!res.ok) {
      setActionNotice({ variant: "danger", text: res.message });
      return;
    }
    setActionNotice({
      variant: "success",
      text: `Đã lưu trữ bộ Quiz "${title}". Lịch sử làm bài vẫn được bảo toàn.`,
    });
    void loadData();
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải thư viện Bộ Quiz..." />;
  }

  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để sử dụng Bộ Quiz Hóa học"
        description="Bạn cần đăng nhập tài khoản học sinh hoặc giáo viên để sinh Quiz ngẫu nhiên, tự soạn đề và lưu lịch sử điểm."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập ngay
          </Link>
        }
      />
    );
  }

  if (viewState === "error") {
    return (
      <ErrorState
        title="Không thể tải danh sách Bộ Quiz"
        description={errorMessage}
        onRetry={() => void loadData()}
      />
    );
  }

  const randomPct =
    quotas && quotas.maxRandomQuizzesPerWeek > 0
      ? Math.min(
          100,
          Math.round(
            (quotas.randomQuizzesUsedThisWeek / quotas.maxRandomQuizzesPerWeek) *
              100,
          ),
        )
      : 0;
  const customPct =
    quotas && quotas.maxCustomQuizzesTotal > 0
      ? Math.min(
          100,
          Math.round(
            (quotas.customQuizzesUsedTotal / quotas.maxCustomQuizzesTotal) * 100,
          ),
        )
      : 0;

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-[var(--text-soft)]">
        <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
          Trang chủ
        </Link>{" "}
        / <span className="font-bold text-[var(--text-ink)]">Bộ Quiz Hóa học</span>
      </p>

      {/* Header & CTA chuẩn Figma W31 (119:2795) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[32px]">
            Bộ Quiz Hóa học (Ngẫu nhiên &amp; Tự tạo)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-soft)]">
            Sinh nhanh đề luyện tập chuẩn GDPT 2018 (24,79 L/mol · IUPAC tiếng
            Anh) hoặc tự soạn bộ Quiz riêng cho bản thân và lớp học.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/quizzes/create"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:opacity-95"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tự soạn Bộ Quiz
          </Link>
          <Link
            href="/quizzes/generate"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:opacity-95"
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
            Sinh Quiz ngẫu nhiên
          </Link>
        </div>
      </div>

      {/* Cảnh báo phiên Quiz đang làm dở (QD-06) */}
      {activeAttempt ? (
        <Alert variant="warning" title="Bạn đang có bài Quiz chưa nộp (AI Tutor đang tạm khóa)">
          <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              Bài <strong>{activeAttempt.quizTitle}</strong> ({activeAttempt.totalQuestions} câu)
              vẫn đang mở. Hoàn thành hoặc kết thúc để mở khóa Trợ lý AI.
            </p>
            <Link
              href={`/quizzes/${activeAttempt.quizId}/play`}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-coral)] px-4 py-2 text-xs font-extrabold text-white"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Tiếp tục làm bài
            </Link>
          </div>
        </Alert>
      ) : null}

      {actionNotice ? (
        <Alert variant={actionNotice.variant}>{actionNotice.text}</Alert>
      ) : null}

      {/* Thanh hạn mức tuần / tổng / XP ngày (QD-19, QD-21) */}
      {quotas ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardContent className="space-y-2 pt-5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--text-soft)]">
                  Quiz ngẫu nhiên ({quotas.weekPeriodKey})
                </span>
                <Badge variant="periwinkle">
                  {quotas.maxRandomQuizzesPerWeek === -1
                    ? "Không giới hạn"
                    : `${quotas.randomQuizzesUsedThisWeek}/${quotas.maxRandomQuizzesPerWeek} tuần này`}
                </Badge>
              </div>
              {quotas.maxRandomQuizzesPerWeek > 0 ? (
                <ProgressBar
                  value={randomPct}
                  tone={randomPct >= 100 ? "coral" : "periwinkle"}
                />
              ) : null}
              <p className="text-xs text-[var(--text-soft)]">
                Tối đa {quotas.maxQuestionsPerRandomQuiz} câu/đề · Gói{" "}
                <strong>{quotas.planCode}</strong>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 pt-5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--text-soft)]">Bộ Quiz tự soạn</span>
                <Badge variant="mint">
                  {quotas.maxCustomQuizzesTotal === -1
                    ? `${quotas.customQuizzesUsedTotal} bộ`
                    : `${quotas.customQuizzesUsedTotal}/${quotas.maxCustomQuizzesTotal} bộ`}
                </Badge>
              </div>
              {quotas.maxCustomQuizzesTotal > 0 ? (
                <ProgressBar
                  value={customPct}
                  tone={customPct >= 100 ? "coral" : "mint"}
                />
              ) : null}
              <p className="text-xs text-[var(--text-soft)]">
                Tối đa {quotas.maxQuestionsPerCustomQuiz} câu/bộ · Tự soạn nhận{" "}
                <strong>0 XP</strong> (QD-19)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 pt-5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--text-soft)]">Lượt Quiz nhận XP hôm nay</span>
                <Badge variant="sun">
                  {quotas.quizXpAwardedToday}/{quotas.maxQuizXpAttemptsPerDay} lượt
                </Badge>
              </div>
              <ProgressBar
                value={Math.min(
                  100,
                  Math.round(
                    (quotas.quizXpAwardedToday / quotas.maxQuizXpAttemptsPerDay) *
                      100,
                  ),
                )}
                tone="sun"
              />
              <p className="text-xs text-[var(--text-soft)]">
                Tối đa +35 XP/bộ cho Quiz ngẫu nhiên &amp; biên soạn chuẩn (tối đa 3 lượt/ngày).
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Tabs & bộ lọc */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          activeTabId={tab}
          onTabChange={(next: string) => {
            setTab(next as LibraryTab);
            setPage(1);
          }}
          items={[
            { id: "mine", label: "Bộ Quiz của tôi", content: null },
            { id: "public", label: "Khám phá công khai", content: null },
            { id: "history", label: "Lịch sử làm bài", content: null },
          ]}
        />

        {tab !== "history" ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              aria-label="Lọc theo khối lớp"
              value={gradeFilter}
              onChange={(e) => {
                setGradeFilter(e.target.value);
                setPage(1);
              }}
              className="sm:w-44"
            >
              <option value="">Tất cả khối lớp</option>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Tìm tên bộ Quiz"
              placeholder="Tìm tên bộ Quiz..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="sm:w-64"
            />
          </div>
        ) : null}
      </div>

      {/* Nội dung theo Tab */}
      {tab === "history" ? (
        attempts.length === 0 ? (
          <EmptyState
            title="Chưa có lịch sử làm bài Quiz"
            description="Hãy sinh một bộ Quiz ngẫu nhiên hoặc chọn bộ Quiz mẫu công khai để bắt đầu luyện tập."
            action={
              <Link
                href="/quizzes/generate"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
              >
                Sinh Quiz ngẫu nhiên
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {attempts.map((a) => (
              <Card key={a.attemptId}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      variant={
                        a.status === "SUBMITTED"
                          ? "mint"
                          : a.status === "IN_PROGRESS"
                            ? "sun"
                            : "neutral"
                      }
                    >
                      {ATTEMPT_STATUS_LABELS[a.status]}
                    </Badge>
                    <span className="text-xs text-[var(--text-soft)]">
                      {a.gradeName} · {QUIZ_SOURCE_LABELS[a.quizSource]}
                    </span>
                  </div>
                  <CardTitle className="mt-1 text-base">{a.quizTitle}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    {a.status === "SUBMITTED" ? (
                      <>
                        <span className="font-extrabold text-[var(--brand-periwinkle)]">
                          {a.score10.toFixed(2)} / 10 điểm
                        </span>
                        <span className="text-[var(--text-soft)]">
                          Đúng {a.correctCount}/{a.totalQuestions} câu
                        </span>
                        <Badge variant="sun">+{a.xpAwarded} XP</Badge>
                      </>
                    ) : (
                      <span className="text-[var(--text-soft)]">
                        Tổng {a.totalQuestions} câu hỏi
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-[var(--text-soft)]">
                      {new Date(a.startedAt).toLocaleString("vi-VN")}
                    </span>
                    <Link
                      href={`/quizzes/${a.quizId}/play?attemptId=${a.attemptId}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                    >
                      {a.status === "IN_PROGRESS" ? (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Tiếp tục làm
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Xem chữa bài
                        </>
                      )}
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : quizzes.length === 0 ? (
        <EmptyState
          title={
            tab === "mine"
              ? "Bạn chưa có bộ Quiz nào"
              : "Chưa tìm thấy bộ Quiz công khai phù hợp"
          }
          description={
            tab === "mine"
              ? "Bắt đầu bằng cách sinh một bộ Quiz ngẫu nhiên chuẩn GDPT 2018 hoặc tự soạn bộ câu hỏi ôn tập riêng."
              : "Hãy thử bỏ bộ lọc khối lớp hoặc từ khóa tìm kiếm."
          }
          action={
            tab === "mine" ? (
              <Link
                href="/quizzes/generate"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
              >
                Tạo bộ Quiz đầu tiên
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => (
            <Card key={q.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="periwinkle">{q.gradeName}</Badge>
                  <Badge variant={q.quizSource === "CUSTOM_USER" ? "neutral" : "mint"}>
                    {QUIZ_SOURCE_LABELS[q.quizSource]}
                  </Badge>
                  {q.status === "IN_REVIEW" ? (
                    <Badge variant="sun">{QUIZ_STATUS_LABELS[q.status]}</Badge>
                  ) : null}
                </div>
                <CardTitle className="mt-2 line-clamp-2 text-base">
                  {q.title}
                </CardTitle>
                {q.description ? (
                  <CardDescription className="line-clamp-2">
                    {q.description}
                  </CardDescription>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-soft)]">
                  <span>{q.questionCount} câu</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {q.timeLimitMinutes ? `${q.timeLimitMinutes} phút` : "Không giới hạn"}
                  </span>
                  <span>{QUIZ_VISIBILITY_LABELS[q.visibility]}</span>
                  {q.bestScore10 !== null ? (
                    <Badge variant="mint">Cao nhất: {q.bestScore10.toFixed(2)}/10</Badge>
                  ) : null}
                </div>

                {q.quizSource === "CUSTOM_USER" && q.isLockedForEdit ? (
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A5600]">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Đã có {q.attemptsCount} lượt làm · Khóa sửa trực tiếp (nhân bản để sửa)
                  </p>
                ) : null}

                {q.quizSource !== "CUSTOM_USER" ? (
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-periwinkle)]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Nhận đến +35 XP (tối đa 3 lượt/ngày)
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    href={`/quizzes/${q.id}/play`}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-periwinkle)] px-3.5 py-2 text-xs font-bold text-white hover:opacity-95"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Làm bài
                  </Link>

                  {q.isOwner &&
                  q.quizSource === "CUSTOM_USER" &&
                  !q.isLockedForEdit ? (
                    <Link
                      href={`/quizzes/create?editId=${q.id}`}
                      aria-label={`Chỉnh sửa ${q.title}`}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Sửa
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyId === q.id}
                      onClick={() => void handleClone(q.id)}
                      aria-label={`Nhân bản ${q.title}`}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Nhân bản
                    </Button>
                  )}

                  {q.isOwner ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === q.id}
                      onClick={() => void handleArchive(q.id, q.title)}
                      aria-label={`Lưu trữ ${q.title}`}
                    >
                      <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Phân trang */}
      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Trang trước
          </Button>
          <span className="text-xs font-bold text-[var(--text-soft)]">
            Trang {page} / {totalPages}
          </span>
          <Button
            type="button"
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Trang sau
          </Button>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, Clock, Search, Sparkles } from "lucide-react";
import type {
  GradeCode,
  GradeDto,
  LessonListItemDto,
  TopicDto,
} from "@learnchemix/api-contracts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  MoleculeGlyph,
  ProgressBar,
  Select,
  type MoleculeVariant,
} from "@learnchemix/ui";
import { DynamicSafeAdBanner } from "@/components/dynamic-safe-ad-banner";
import { fetchGrades } from "@/lib/api-client/auth";
import { fetchLessons, fetchTopics } from "@/lib/api-client/lessons";
import { fetchMyMonetization } from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function LessonLibraryView() {
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [topics, setTopics] = React.useState<TopicDto[]>([]);
  const [lessons, setLessons] = React.useState<LessonListItemDto[]>([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [selectedGrade, setSelectedGrade] = React.useState<GradeCode | "">("");
  const [selectedTopicId, setSelectedTopicId] = React.useState("");
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [adFree, setAdFree] = React.useState(false);

  React.useEffect(() => {
    void Promise.all([fetchGrades(), fetchTopics()]).then(([gRes, tRes]) => {
      if (gRes.ok) setGrades(gRes.data);
      if (tRes.ok) setTopics(tRes.data);
    });
  }, []);

  const loadLessons = React.useCallback(async () => {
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

    const [res, monRes] = await Promise.all([
      fetchLessons(token, {
        page,
        limit: 12,
        gradeCode: selectedGrade || undefined,
        topicId: selectedTopicId || undefined,
        search: appliedSearch || undefined,
      }),
      fetchMyMonetization(token),
    ]);

    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    if (monRes.ok) {
      setAdFree(monRes.data.adFree);
    }
    setLessons(res.data);
    setTotalPages(res.meta.totalPages ?? 1);
    setState("ready");
  }, [page, selectedGrade, selectedTopicId, appliedSearch]);

  React.useEffect(() => {
    void loadLessons();
  }, [loadLessons]);

  const filteredTopics = React.useMemo(
    () =>
      selectedGrade
        ? topics.filter((t) => t.gradeCode === selectedGrade)
        : topics,
    [topics, selectedGrade],
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải thư viện bài học Hóa học..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để mở thư viện bài học lớp 8–12"
        description="Học sinh và Giáo viên cần đăng nhập để xem bài học chuẩn GDPT 2018, lưu tiến độ tự động và tải tài liệu học tập."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/login?next=/lessons"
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

  if (state === "error") {
    return (
      <ErrorState
        title="Không thể tải thư viện bài học"
        description={errorMessage}
        onRetry={() => void loadLessons()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Header ngang không đóng hộp chuẩn Figma W02 (102:1102) */}
      <div className="space-y-4">
        <p className="text-xs font-semibold text-[var(--text-soft)]">
          <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
            Trang chủ
          </Link>{" "}
          / <span className="font-bold text-[var(--text-ink)]">Thư viện bài học</span>
        </p>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[32px]">
              Thư viện bài học Hóa học
            </h1>
            <p className="mt-1 text-sm text-[var(--text-soft)]">
              Tài liệu lý thuyết chuẩn GDPT 2018 (Lớp 8–12) kèm video bài giảng
              YouTube chọn lọc theo từng khối lớp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <form
              onSubmit={handleSearchSubmit}
              className="flex w-full items-center gap-2 sm:w-auto"
            >
              <div className="relative flex-1 sm:w-[270px]">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-soft)]"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Tìm kiếm bài học theo từ khóa"
                  placeholder="Tìm bài học, công thức..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="rounded-full pl-10"
                />
              </div>
              <Button type="submit" variant="primary" size="sm">
                Tìm
              </Button>
            </form>
            <Link
              href="/lessons/resources"
              className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]"
            >
              Tài liệu nâng cao &amp; Giáo án
            </Link>
          </div>
        </div>
      </div>

      {/* Thanh lọc Pill gọn chuẩn Figma W02 */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Lọc theo khối lớp"
          >
            <span className="mr-1 text-xs font-bold text-[var(--text-soft)]">
              Khối lớp:
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedGrade("");
                setSelectedTopicId("");
                setPage(1);
              }}
              className={
                selectedGrade === ""
                  ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                  : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Tất cả
            </button>
            {grades.map((g) => {
              const active = selectedGrade === g.code;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setSelectedGrade(g.code);
                    setSelectedTopicId("");
                    setPage(1);
                  }}
                  className={
                    active
                      ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                      : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
                  }
                >
                  {g.name}
                </button>
              );
            })}
          </div>

          <div className="w-full lg:w-[280px]">
            <Select
              aria-label="Lọc theo chuyên đề"
              value={selectedTopicId}
              onChange={(e) => {
                setSelectedTopicId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả chuyên đề</option>
              {filteredTopics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.gradeName} · {topic.title}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {lessons.length === 0 ? (
        <EmptyState
          title="Chưa tìm thấy bài học phù hợp"
          description="Thử chọn khối lớp khác hoặc xóa từ khóa tìm kiếm."
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSelectedGrade("");
                setSelectedTopicId("");
                setSearchInput("");
                setAppliedSearch("");
                setPage(1);
              }}
            >
              Xóa bộ lọc
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {lessons.map((lesson, idx) => {
            const pct = lesson.progress?.progressPercent ?? 0;
            const variants: readonly MoleculeVariant[] = [
              "h2o",
              "co2",
              "nacl",
              "nh3",
            ];
            const glyph = variants[idx % variants.length] ?? "h2o";
            const statusBadge =
              lesson.progress?.status === "COMPLETED"
                ? { text: "ĐÃ HOÀN THÀNH", variant: "mint" as const }
                : pct > 0
                  ? { text: "ĐANG HỌC", variant: "periwinkle" as const }
                  : { text: lesson.grade.name.toUpperCase(), variant: "coral" as const };

            return (
              <Card
                key={lesson.id}
                className="flex flex-col justify-between transition-colors hover:border-[var(--brand-periwinkle)]/45"
              >
                <CardHeader className="space-y-3 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={statusBadge.variant}>
                        {statusBadge.text}
                      </Badge>
                      <Badge variant="sun">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />+
                        {lesson.xpReward} XP
                      </Badge>
                    </div>
                    <MoleculeGlyph variant={glyph} />
                  </div>
                  <CardTitle className="text-lg leading-snug">
                    {lesson.title}
                  </CardTitle>
                  <CardDescription className="line-clamp-2 text-xs">
                    {lesson.grade.name} · {lesson.sectionCount} mục ·{" "}
                    {lesson.estimatedMinutes} phút · {lesson.summary}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3 pb-4">
                  <ProgressBar
                    value={pct}
                    label="Tiến độ học"
                    showValue
                    inlineValue
                    tone="mint"
                  />
                </CardContent>

                <CardFooter className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 py-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]">
                    <Clock className="h-3.5 w-3.5 text-[var(--brand-coral)]" aria-hidden="true" />
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    {lesson.resourceCount} tài liệu
                  </span>
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/lessons/${lesson.slug}`}
                      className="inline-flex min-h-[36px] items-center text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
                    >
                      Tổng quan
                    </Link>
                    <Link
                      href={`/lessons/${lesson.slug}/read`}
                      className="inline-flex min-h-[36px] items-center text-xs font-extrabold text-[var(--brand-periwinkle)] hover:underline"
                    >
                      {pct > 0 ? "Học tiếp →" : "Mở bài →"}
                    </Link>
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Trang {page} / {totalPages}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Trang trước
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Trang sau
            </Button>
          </div>
        </div>
      ) : null}

      {/* Đúng 1 trong 3 slot quảng cáo được phép trên thư viện (QD-23); không đặt trong bài học chi tiết/đọc bài */}
      <DynamicSafeAdBanner
        slot="LESSON_LIBRARY_BOTTOM"
        isPremiumUser={adFree}
      />
    </div>
  );
}

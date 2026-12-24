"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Sparkles,
} from "lucide-react";
import type { LessonDetailDto } from "@learnchemix/api-contracts";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  LoadingState,
  ProgressBar,
} from "@learnchemix/ui";
import { fetchLessonDetail } from "@/lib/api-client/lessons";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function LessonDetailView({ slug }: { slug: string }) {
  const [lesson, setLesson] = React.useState<LessonDetailDto | null>(null);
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

    const res = await fetchLessonDetail(token, slug);
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setLesson(res.data);
    setState("ready");
  }, [slug]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") {
    return <LoadingState title="Đang tải tổng quan bài học..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Vui lòng đăng nhập để xem chi tiết bài học"
        description="Hệ thống chỉ hiển thị bài học đã xuất bản cho người dùng đã xác thực."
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

  if (state === "error" || !lesson) {
    return (
      <ErrorState
        title="Không tìm thấy bài học"
        description={errorMessage || "Bài học không tồn tại hoặc chưa được xuất bản."}
        onRetry={() => void load()}
        action={
          <Link
            href="/lessons"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
          >
            Quay lại Thư viện
          </Link>
        }
      />
    );
  }

  const pct = lesson.progress?.progressPercent ?? 0;

  return (
    <div className="space-y-6">
      <Link
        href="/lessons"
        className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Quay lại Thư viện bài học
      </Link>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="periwinkle">{lesson.grade.name}</Badge>
            <Badge variant="neutral">{lesson.topic.title}</Badge>
            <Badge variant="mint">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              +{lesson.xpReward} XP khi hoàn thành
            </Badge>
          </div>
          <CardTitle className="text-2xl sm:text-3xl">{lesson.title}</CardTitle>
          <CardDescription className="text-base">{lesson.summary}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-[var(--text-soft)]">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4" aria-hidden="true" />
              Ước tính {lesson.estimatedMinutes} phút
            </span>
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              {lesson.sections.length} mục nội dung
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="h-4 w-4" aria-hidden="true" />
              {lesson.resources.length} tài liệu &amp; video
            </span>
          </div>

          <ProgressBar
            value={pct}
            label="Tiến độ hoàn thành của bạn"
            showValue
            tone={pct >= 100 ? "mint" : "periwinkle"}
          />

          <div className="flex flex-wrap gap-3">
            <Link
              href={`/lessons/${lesson.slug}/read`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-6 py-2.5 text-sm font-bold text-white hover:opacity-95"
            >
              {pct > 0 ? "Tiếp tục đọc bài học" : "Bắt đầu đọc bài học"}
            </Link>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Mục tiêu học tập</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm text-[var(--text-ink)]">
              {lesson.learningObjectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-mint)]"
                    aria-hidden="true"
                  />
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Nội dung &amp; Tài liệu đi kèm</CardTitle>
            <CardDescription>
              Không hiển thị quảng cáo trong chi tiết và trang đọc bài học (QD-23).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ol className="space-y-2 text-sm">
              {lesson.sections.map((sec) => (
                <li
                  key={sec.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                >
                  <span className="font-semibold text-[var(--text-ink)]">
                    {sec.title}
                  </span>
                  {sec.hasQuickCheck ? (
                    <Badge variant="periwinkle">Có Thử nhớ nhanh</Badge>
                  ) : null}
                </li>
              ))}
            </ol>

            {lesson.resources.length > 0 ? (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-soft)]">
                  Tài liệu &amp; Video ({lesson.resources.length})
                </p>
                {lesson.resources.map((res) => (
                  <div
                    key={res.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-[var(--text-ink)]">
                      {res.title}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={res.accessTier === "PREMIUM" ? "sun" : "mint"}
                      >
                        {res.accessTier}
                      </Badge>
                      {res.audience === "TEACHER_ONLY" ? (
                        <Badge variant="coral">Giáo viên</Badge>
                      ) : null}
                      {res.isLocked ? (
                        <Lock
                          className="h-3.5 w-3.5 text-[var(--text-soft)]"
                          aria-label="Đang khóa"
                        />
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

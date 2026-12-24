"use client";

import * as React from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Lightbulb,
  Lock,
} from "lucide-react";
import type {
  LessonReaderDto,
  LessonResourcePublicDto,
  QuickCheckOptionKey,
  QuickCheckSubmitResultDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ChemFormula,
  ErrorState,
  ForbiddenState,
  LoadingState,
  ProgressBar,
} from "@learnchemix/ui";
import {
  fetchLessonReader,
  requestResourceSignedUrl,
  submitLessonQuickCheck,
  updateLessonProgress,
} from "@/lib/api-client/lessons";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import { LazyYouTubePlayer } from "./lazy-youtube-player";

export function LessonReaderView({ slug }: { slug: string }) {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [reader, setReader] = React.useState<LessonReaderDto | null>(null);
  const [activeSectionId, setActiveSectionId] = React.useState<string>("");
  const [selectedOption, setSelectedOption] = React.useState<
    Record<string, QuickCheckOptionKey>
  >({});
  const [checkResult, setCheckResult] = React.useState<
    Record<string, QuickCheckSubmitResultDto>
  >({});

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [actionNotice, setActionNotice] = React.useState<{
    variant: "success" | "danger" | "warning" | "info";
    text: string;
  } | null>(null);
  const [busyKey, setBusyKey] = React.useState<string | null>(null);

  const loadReader = React.useCallback(async () => {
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

    setAccessToken(token);
    const res = await fetchLessonReader(token, slug);
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setReader(res.data);
    setActiveSectionId(
      res.data.progress.lastSectionId ?? res.data.sections[0]?.id ?? "",
    );
    setState("ready");
  }, [slug]);

  React.useEffect(() => {
    void loadReader();
  }, [loadReader]);

  const handleMarkSectionDone = async (sectionId: string) => {
    if (!accessToken || !reader) return;
    setBusyKey(`progress:${sectionId}`);
    setActionNotice(null);

    const nextCompleted = Array.from(
      new Set([...reader.progress.completedSectionIds, sectionId]),
    );
    const res = await updateLessonProgress(accessToken, slug, {
      lastSectionId: sectionId,
      completedSectionIds: nextCompleted,
    });
    setBusyKey(null);

    if (!res.ok) {
      setActionNotice({ variant: "danger", text: res.message });
      return;
    }

    setReader({ ...reader, progress: res.data });
    setActionNotice({
      variant: "success",
      text: `Đã cập nhật tiến độ học: ${res.data.progressPercent}%.`,
    });
  };

  const handleSubmitQuickCheck = async (sectionId: string) => {
    if (!accessToken || !reader) return;
    const chosen = selectedOption[sectionId];
    if (!chosen) {
      setActionNotice({
        variant: "warning",
        text: "Hãy chọn một phương án A/B/C/D trước khi kiểm tra.",
      });
      return;
    }

    setBusyKey(`qc:${sectionId}`);
    setActionNotice(null);

    const res = await submitLessonQuickCheck(accessToken, slug, sectionId, {
      selectedOptionKey: chosen,
    });
    setBusyKey(null);

    if (!res.ok) {
      setActionNotice({ variant: "danger", text: res.message });
      return;
    }

    setCheckResult((prev) => ({ ...prev, [sectionId]: res.data }));
    setReader({ ...reader, progress: res.data.progress });
  };

  const handleDownloadResource = async (resource: LessonResourcePublicDto) => {
    if (!accessToken) return;
    setBusyKey(`dl:${resource.id}`);
    setActionNotice(null);

    const res = await requestResourceSignedUrl(accessToken, resource.id);
    setBusyKey(null);

    if (!res.ok) {
      setActionNotice({ variant: "warning", text: res.message });
      return;
    }

    window.open(res.data.url, "_blank", "noopener,noreferrer");
    setActionNotice({
      variant: "success",
      text: `Đã cấp liên kết tải tạm cho "${res.data.title}" (hết hạn sau ${Math.round(
        res.data.expiresInSeconds / 60,
      )} phút).`,
    });
  };

  if (state === "loading") {
    return <LoadingState title="Đang mở nội dung bài học Hóa học..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Bạn cần đăng nhập để đọc bài học"
        description="Đăng nhập để đọc toàn bộ bài học, làm câu Thử nhớ nhanh và lưu tiến độ."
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

  if (state === "error" || !reader) {
    return (
      <ErrorState
        title="Không thể mở bài học"
        description={errorMessage || "Bài học không tồn tại hoặc chưa xuất bản."}
        onRetry={() => void loadReader()}
      />
    );
  }

  const activeSection =
    reader.sections.find((s) => s.id === activeSectionId) ?? reader.sections[0];
  const completedSet = new Set(reader.progress.completedSectionIds);
  const videoResources = reader.resources.filter(
    (r) => r.resourceType === "YOUTUBE_VIDEO" && r.youtubeEmbedUrl,
  );
  const docResources = reader.resources.filter(
    (r) => r.resourceType !== "YOUTUBE_VIDEO",
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/lessons/${reader.lesson.slug}`}
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Chi tiết bài học
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="periwinkle">{reader.lesson.grade.name}</Badge>
          <Badge variant="neutral">{reader.lesson.topic.title}</Badge>
          <Badge
            variant={reader.progress.status === "COMPLETED" ? "mint" : "sun"}
          >
            {reader.progress.progressPercent}% hoàn thành
          </Badge>
        </div>
      </div>

      {actionNotice ? (
        <Alert variant={actionNotice.variant}>{actionNotice.text}</Alert>
      ) : null}

      {/* Bố cục đọc bài 3 cột (W19) — KHÔNG chứa quảng cáo theo QD-23 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cột trái: Mục lục & Tiến độ */}
        <aside className="space-y-4 lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Mục lục bài học</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ProgressBar
                value={reader.progress.progressPercent}
                label="Tiến độ"
                showValue
                tone={reader.progress.progressPercent >= 100 ? "mint" : "periwinkle"}
              />
              <nav aria-label="Mục lục bài học" className="flex flex-col gap-1.5">
                {reader.sections.map((sec) => {
                  const isActive = sec.id === activeSection?.id;
                  const isDone = completedSet.has(sec.id);
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setActiveSectionId(sec.id)}
                      aria-current={isActive ? "step" : undefined}
                      className={
                        isActive
                          ? "flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl bg-[var(--tint-periwinkle)] px-3 py-2 text-left text-xs font-bold text-[var(--brand-periwinkle)]"
                          : "flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
                      }
                    >
                      <span className="line-clamp-2">{sec.title}</span>
                      {isDone ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[var(--brand-mint)]"
                          aria-label="Đã hoàn thành mục"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </CardContent>
          </Card>
        </aside>

        {/* Cột giữa: Nội dung bài học + KaTeX mhchem + Câu Thử nhớ nhanh */}
        <section className="space-y-5 lg:col-span-6">
          <Card>
            <CardHeader className="space-y-2 border-b border-[var(--border-subtle)]">
              <h1 className="text-xl font-extrabold text-[var(--text-ink)] sm:text-2xl">
                {reader.lesson.title}
              </h1>
              {activeSection ? (
                <p className="text-sm font-bold text-[var(--brand-periwinkle)]">
                  {activeSection.title}
                </p>
              ) : null}
            </CardHeader>

            {activeSection ? (
              <CardContent className="space-y-6 pt-5">
                {/* Markdown render an toàn thành React elements (không raw HTML, không dangerouslySetInnerHTML) */}
                <div className="space-y-3 text-sm leading-relaxed text-[var(--text-ink)] sm:text-base [&_code]:rounded-md [&_code]:bg-[var(--bg-canvas)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-5">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {activeSection.contentMarkdown}
                  </ReactMarkdown>
                </div>

                {/* Phương trình Hóa học qua component duy nhất ChemFormula (KaTeX + mhchem) */}
                {activeSection.chemicalEquations.length > 0 ? (
                  <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--brand-periwinkle)]">
                      Phương trình hóa học chuẩn
                    </p>
                    <div className="space-y-3">
                      {activeSection.chemicalEquations.map((eq, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                        >
                          <ChemFormula
                            expression={eq.latex || eq.equation}
                            rawLatex={Boolean(eq.latex)}
                            displayMode
                            className="text-base text-[var(--text-ink)]"
                          />
                          {eq.note ? (
                            <p className="mt-1 text-xs text-[var(--text-soft)]">
                              {eq.note}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {activeSection.quickTip ? (
                  <Alert variant="info" title="Mẹo ghi nhớ nhanh">
                    <span className="inline-flex items-start gap-2">
                      <Lightbulb
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{activeSection.quickTip}</span>
                    </span>
                  </Alert>
                ) : null}

                {/* Câu Thử nhớ nhanh — TUYỆT ĐỐI không có dấu đáp án đúng trước khi nộp (Bất biến 1 & QD-24) */}
                {activeSection.quickCheckQuestion ? (
                  <div className="space-y-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--tint-butter)]/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-extrabold text-[var(--text-ink)]">
                        Thử nhớ nhanh
                      </p>
                      <Badge variant="neutral">Tính vào tiến độ bài học</Badge>
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-ink)]">
                      {activeSection.quickCheckQuestion.prompt}
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activeSection.quickCheckQuestion.options.map((opt) => {
                        const chosen = selectedOption[activeSection.id] === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() =>
                              setSelectedOption((prev) => ({
                                ...prev,
                                [activeSection.id]: opt.key,
                              }))
                            }
                            aria-pressed={chosen}
                            className={
                              chosen
                                ? "flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3.5 py-2 text-left text-sm font-bold text-[var(--text-ink)]"
                                : "flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-left text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                            }
                          >
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-canvas)] text-xs font-extrabold">
                              {opt.key}
                            </span>
                            <span>{opt.text}</span>
                          </button>
                        );
                      })}
                    </div>

                    <Button
                      type="button"
                      variant="primary"
                      disabled={busyKey === `qc:${activeSection.id}`}
                      onClick={() => void handleSubmitQuickCheck(activeSection.id)}
                    >
                      {busyKey === `qc:${activeSection.id}`
                        ? "Đang chấm đáp án..."
                        : "Kiểm tra đáp án"}
                    </Button>

                    {checkResult[activeSection.id] ? (
                      <Alert
                        variant={
                          checkResult[activeSection.id]!.isCorrect
                            ? "success"
                            : "danger"
                        }
                        title={
                          checkResult[activeSection.id]!.isCorrect
                            ? "Chính xác!"
                            : "Chưa chính xác — hãy xem lời giải"
                        }
                      >
                        {checkResult[activeSection.id]!.explanation}
                      </Alert>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                    <span className="text-xs text-[var(--text-soft)]">
                      {completedSet.has(activeSection.id)
                        ? "Bạn đã đánh dấu hoàn thành mục này."
                        : "Đánh dấu hoàn thành mục để cập nhật tiến độ học."}
                    </span>
                    <Button
                      type="button"
                      variant={
                        completedSet.has(activeSection.id) ? "secondary" : "primary"
                      }
                      disabled={busyKey === `progress:${activeSection.id}`}
                      onClick={() => void handleMarkSectionDone(activeSection.id)}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {completedSet.has(activeSection.id)
                        ? "Đã hoàn thành mục"
                        : "Hoàn thành mục này"}
                    </Button>
                  </div>
                )}
              </CardContent>
            ) : null}
          </Card>
        </section>

        {/* Cột phải: Tài liệu tải về (Signed URL <= 5 phút) & Video YouTube tải lười */}
        <aside className="space-y-4 lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Tài liệu &amp; Video</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {docResources.length === 0 && videoResources.length === 0 ? (
                <p className="text-xs text-[var(--text-soft)]">
                  Bài học này chưa có tài liệu đính kèm.
                </p>
              ) : null}

              {docResources.map((res) => (
                <div
                  key={res.id}
                  className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={res.accessTier === "PREMIUM" ? "sun" : "mint"}
                    >
                      {res.accessTier}
                    </Badge>
                    {res.audience === "TEACHER_ONLY" ? (
                      <Badge variant="coral">Giáo viên VERIFIED</Badge>
                    ) : null}
                  </div>
                  <p className="text-xs font-bold text-[var(--text-ink)]">
                    {res.title}
                  </p>

                  {res.isLocked ? (
                    <p className="flex items-start gap-1.5 text-[11px] text-[var(--text-soft)]">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{res.lockReason}</span>
                    </p>
                  ) : res.hasDownloadFile ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      disabled={busyKey === `dl:${res.id}`}
                      onClick={() => void handleDownloadResource(res)}
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyKey === `dl:${res.id}`
                        ? "Đang cấp link tạm..."
                        : "Tải tài liệu"}
                    </Button>
                  ) : res.externalUrl ? (
                    <a
                      href={res.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[var(--brand-periwinkle)] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Mở liên kết tham khảo
                    </a>
                  ) : null}
                </div>
              ))}

              {videoResources.map((vid) => (
                <LazyYouTubePlayer
                  key={vid.id}
                  title={vid.title}
                  embedUrl={vid.youtubeEmbedUrl!}
                  watchUrl={vid.youtubeWatchUrl}
                  channelName={vid.providerChannel}
                  durationSeconds={vid.durationSeconds}
                />
              ))}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

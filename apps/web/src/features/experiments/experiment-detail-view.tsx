"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipBack,
  SkipForward,
} from "lucide-react";
import type {
  ExperimentDetailDto,
  ExperimentStepQuickCheckResultDto,
  QuickCheckOptionKey,
} from "@learnchemix/api-contracts";
import { resolveVisualState } from "@learnchemix/shared-validation";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChemFormula,
  ErrorState,
  Experiment2DCanvas,
  ForbiddenState,
  LoadingState,
  ProgressBar,
  Tabs,
} from "@learnchemix/ui";
import {
  fetchExperimentDetail,
  recordExperimentView,
  submitExperimentStepQuickCheck,
} from "@/lib/api-client/experiments";
import { LazyYouTubePlayer } from "@/features/lessons/lazy-youtube-player";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function ExperimentDetailView({ slug }: { slug: string }) {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [exp, setExp] = React.useState<ExperimentDetailDto | null>(null);
  const [stepIndex, setStepIndex] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<"2d" | "video">("2d");

  const [selectedChoice, setSelectedChoice] = React.useState<
    Record<string, QuickCheckOptionKey>
  >({});
  const [qcResults, setQcResults] = React.useState<
    Record<string, ExperimentStepQuickCheckResultDto>
  >({});
  const [busyQcId, setBusyQcId] = React.useState<string | null>(null);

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

    setAccessToken(token);
    const res = await fetchExperimentDetail(token, slug);
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setExp(res.data);
    setActiveTab(res.data.mode === "YOUTUBE_REAL" ? "video" : "2d");
    setState("ready");
  }, [slug]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Phát tự động qua các bước 2D (tôn trọng nút Dừng và tự dừng ở bước cuối)
  React.useEffect(() => {
    if (!isPlaying || !exp || exp.steps.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev + 1 >= exp.steps.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2800);

    return () => window.clearInterval(timer);
  }, [isPlaying, exp]);

  const expId = exp?.id ?? null;
  const currentStepOrder = exp?.steps[stepIndex]?.stepOrder ?? null;
  const visibleStartMsRef = React.useRef<number | null>(null);
  const accumulatedVisibleMsRef = React.useRef<number>(0);
  const latestStepOrderRef = React.useRef<number>(0);
  const accessTokenRef = React.useRef<string | null>(null);
  const slugRef = React.useRef<string>(slug);

  React.useEffect(() => {
    accessTokenRef.current = accessToken;
    slugRef.current = slug;
  }, [accessToken, slug]);

  React.useEffect(() => {
    latestStepOrderRef.current = currentStepOrder ?? 0;
  }, [currentStepOrder]);

  const consumeElapsedVisibleSeconds = React.useCallback((): number => {
    const now = Date.now();
    if (visibleStartMsRef.current !== null) {
      accumulatedVisibleMsRef.current += Math.max(
        0,
        now - visibleStartMsRef.current,
      );
      visibleStartMsRef.current =
        typeof document !== "undefined" && document.visibilityState === "hidden"
          ? null
          : now;
    }
    const wholeSeconds = Math.floor(accumulatedVisibleMsRef.current / 1000);
    accumulatedVisibleMsRef.current -= wholeSeconds * 1000;
    return wholeSeconds;
  }, []);

  const flushExperimentView = React.useCallback(
    (stepOrder: number, watchSecondsDelta: number) => {
      const token = accessTokenRef.current;
      if (!token) return;
      void recordExperimentView(token, slugRef.current, {
        lastStepOrder: stepOrder,
        watchSecondsDelta,
      }).then((res) => {
        if (res.ok) {
          setExp((prev) =>
            prev
              ? {
                  ...prev,
                  view: {
                    lastStepOrder: Math.max(
                      prev.view.lastStepOrder,
                      res.data.lastStepOrder,
                    ),
                    watchSeconds: Math.max(
                      prev.view.watchSeconds,
                      res.data.watchSeconds,
                    ),
                    isCompleted: prev.view.isCompleted || res.data.isCompleted,
                    lastViewedAt: res.data.lastViewedAt ?? prev.view.lastViewedAt,
                  },
                }
              : prev,
          );
        }
      });
    },
    [],
  );

  // Đo thời gian hiển thị thực (dừng khi ẩn tab, flush định kỳ 10s và khi rời trang)
  React.useEffect(() => {
    if (!accessToken || !expId) return;

    accumulatedVisibleMsRef.current = 0;
    visibleStartMsRef.current =
      document.visibilityState === "hidden" ? null : Date.now();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        const delta = consumeElapsedVisibleSeconds();
        visibleStartMsRef.current = null;
        if (delta > 0) {
          flushExperimentView(latestStepOrderRef.current, delta);
        }
      } else {
        visibleStartMsRef.current = Date.now();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      const delta = consumeElapsedVisibleSeconds();
      if (delta > 0) {
        flushExperimentView(latestStepOrderRef.current, delta);
      }
    }, 10_000);

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(intervalId);
      const delta = consumeElapsedVisibleSeconds();
      visibleStartMsRef.current = null;
      if (delta > 0) {
        flushExperimentView(latestStepOrderRef.current, delta);
      }
    };
  }, [accessToken, expId, consumeElapsedVisibleSeconds, flushExperimentView]);

  // Ghi nhận tiến độ bước quan sát kèm đúng số giây hiển thị thực kể từ lần flush trước
  React.useEffect(() => {
    if (!accessToken || !expId || currentStepOrder === null) return;
    latestStepOrderRef.current = currentStepOrder;
    const watchSecondsDelta = consumeElapsedVisibleSeconds();
    flushExperimentView(currentStepOrder, watchSecondsDelta);
  }, [
    accessToken,
    expId,
    currentStepOrder,
    consumeElapsedVisibleSeconds,
    flushExperimentView,
  ]);

  const handleSubmitQuickCheck = async (stepId: string) => {
    if (!accessToken) return;
    const choice = selectedChoice[stepId];
    if (!choice) return;

    setBusyQcId(stepId);
    const res = await submitExperimentStepQuickCheck(accessToken, slug, stepId, {
      selectedOptionKey: choice,
    });
    setBusyQcId(null);

    if (res.ok) {
      setQcResults((prev) => ({ ...prev, [stepId]: res.data }));
    }
  };

  if (state === "loading") {
    return <LoadingState title="Đang mở thí nghiệm Hóa học 2D..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Vui lòng đăng nhập để thực hành thí nghiệm 2D"
        description="Đăng nhập để tương tác mô phỏng 2D, xem video thực nghiệm an toàn và lưu tiến độ quan sát."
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

  if (state === "error" || !exp) {
    return (
      <ErrorState
        title="Không thể mở thí nghiệm"
        description={errorMessage || "Thí nghiệm không tồn tại hoặc chưa xuất bản."}
        onRetry={() => void load()}
      />
    );
  }

  const currentStep = exp.steps[stepIndex];
  const resolvedState = currentStep
    ? resolveVisualState(currentStep.visualStateKey)
    : null;
  const videos = exp.media.filter(
    (m) => m.mediaType === "YOUTUBE_EMBED" && m.embedUrl,
  );
  const progressPct =
    exp.steps.length > 0
      ? Math.round(((stepIndex + 1) / exp.steps.length) * 100)
      : exp.view.isCompleted
        ? 100
        : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/experiments"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại Thư viện thí nghiệm
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="periwinkle">{exp.grade.name}</Badge>
          <Badge variant="neutral">{exp.topic.title}</Badge>
          {exp.view.isCompleted ? (
            <Badge variant="mint">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Đã hoàn thành quan sát
            </Badge>
          ) : null}
        </div>
      </div>

      {/* Cảnh báo an toàn hóa chất bắt buộc (01-bao-mat-va-tre-em.md) — KHÔNG quảng cáo (QD-23) */}
      {exp.safetyWarning ? (
        <Alert variant="warning" title="Cảnh báo an toàn thí nghiệm Hóa học">
          <span className="inline-flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{exp.safetyWarning}</span>
          </span>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="space-y-2">
          <CardTitle className="text-2xl sm:text-3xl">{exp.title}</CardTitle>
          <CardDescription className="text-base">{exp.description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center">
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--text-soft)]">
              Phương trình phản ứng chuẩn
            </p>
            <ChemFormula
              expression={exp.chemicalEquation}
              displayMode
              className="text-base text-[var(--text-ink)]"
            />
          </div>

          {exp.steps.length > 0 && videos.length > 0 ? (
            <Tabs
              activeTabId={activeTab}
              onTabChange={(val) => setActiveTab(val as "2d" | "video")}
              ariaLabel="Chuyển giữa mô phỏng 2D và Video thực tế"
              items={[
                { id: "2d", label: "Mô phỏng 2D tương tác", content: null },
                { id: "video", label: "Video thực nghiệm (YouTube)", content: null },
              ]}
            />
          ) : null}
        </CardContent>
      </Card>

      {activeTab === "2d" && currentStep ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Khung mô phỏng SVG 2D + Nút Phát/Dừng/Lùi/Tiến/Làm lại */}
          <div className="space-y-4 lg:col-span-7">
            <Experiment2DCanvas
              visualStateKey={currentStep.visualStateKey}
              state={resolvedState}
              stepTitle={currentStep.title}
              phenomenonNote={currentStep.phenomenonNote}
              isPlaying={isPlaying}
            />

            <Card>
              <CardContent className="space-y-4 pt-5">
                <ProgressBar
                  value={progressPct}
                  label={`Bước ${stepIndex + 1} / ${exp.steps.length}`}
                  showValue
                  tone="mint"
                />

                <div
                  className="flex flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Điều khiển thí nghiệm 2D"
                >
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={stepIndex <= 0}
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex((i) => Math.max(0, i - 1));
                    }}
                  >
                    <SkipBack className="h-4 w-4" aria-hidden="true" />
                    Lùi bước
                  </Button>

                  <Button
                    type="button"
                    variant="primary"
                    disabled={exp.steps.length <= 1}
                    onClick={() => {
                      if (stepIndex >= exp.steps.length - 1) {
                        setStepIndex(0);
                        setIsPlaying(true);
                      } else {
                        setIsPlaying((p) => !p);
                      }
                    }}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-4 w-4" aria-hidden="true" />
                        Tạm dừng
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" aria-hidden="true" />
                        Phát mô phỏng
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={stepIndex >= exp.steps.length - 1}
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex((i) => Math.min(exp.steps.length - 1, i + 1));
                    }}
                  >
                    Bước tiếp
                    <SkipForward className="h-4 w-4" aria-hidden="true" />
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex(0);
                    }}
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Làm lại
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Cột phải: Thao tác từng bước & Câu hỏi quan sát nhanh */}
          <div className="space-y-4 lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Hướng dẫn từng bước ({exp.steps.length} bước)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {exp.steps.map((step, idx) => {
                  const active = idx === stepIndex;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setStepIndex(idx);
                      }}
                      className={
                        active
                          ? "w-full cursor-pointer rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)]/60 p-3.5 text-left"
                          : "w-full cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-left hover:bg-[var(--bg-canvas)]"
                      }
                    >
                      <p className="text-sm font-extrabold text-[var(--text-ink)]">
                        {step.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-soft)]">
                        {step.instruction}
                      </p>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {currentStep.quickQuestion ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Câu hỏi quan sát nhanh
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm font-semibold text-[var(--text-ink)]">
                    {currentStep.quickQuestion.prompt}
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {currentStep.quickQuestion.options.map((opt) => {
                      const chosen = selectedChoice[currentStep.id] === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setSelectedChoice((prev) => ({
                              ...prev,
                              [currentStep.id]: opt.key,
                            }))
                          }
                          className={
                            chosen
                              ? "flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3.5 py-2 text-left text-sm font-bold"
                              : "flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-left text-sm hover:bg-[var(--bg-canvas)]"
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
                    disabled={
                      !selectedChoice[currentStep.id] ||
                      busyQcId === currentStep.id
                    }
                    onClick={() => void handleSubmitQuickCheck(currentStep.id)}
                  >
                    {busyQcId === currentStep.id
                      ? "Đang kiểm tra..."
                      : "Kiểm tra nhận xét"}
                  </Button>
                  {qcResults[currentStep.id] ? (
                    <Alert
                      variant={
                        qcResults[currentStep.id]!.isCorrect
                          ? "success"
                          : "danger"
                      }
                      title={
                        qcResults[currentStep.id]!.isCorrect
                          ? "Quan sát chính xác!"
                          : "Chưa chính xác — xem giải thích"
                      }
                    >
                      {qcResults[currentStep.id]!.explanation}
                    </Alert>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Video thí nghiệm thực tế</CardTitle>
            <CardDescription>
              Nhúng an toàn qua youtube-nocookie.com, chỉ nạp video khi bạn bấm phát.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {videos.length === 0 ? (
              <p className="text-sm text-[var(--text-soft)]">
                Thí nghiệm này hiện chỉ có chế độ mô phỏng 2D.
              </p>
            ) : (
              videos.map((v) => (
                <LazyYouTubePlayer
                  key={v.id}
                  title={v.title}
                  embedUrl={v.embedUrl!}
                  watchUrl={v.watchUrl}
                  channelName={v.channelName}
                  durationSeconds={v.durationSeconds}
                />
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

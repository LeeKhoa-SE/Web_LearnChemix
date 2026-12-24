"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  Lock,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import type {
  GameAnswerSubmissionResultDto,
  GameSessionDetailDto,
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
} from "@learnchemix/ui";
import { LazyYouTubePlayer } from "@/features/lessons/lazy-youtube-player";
import {
  abandonGameSession,
  fetchGameSessionDetail,
  requestGameHint,
  startOrResumeGameSession,
  submitGameAnswer,
} from "@/lib/api-client/games";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import { GameDragDropBoard } from "./game-drag-drop-board";

function makeClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `req_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`;
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatRemainingTime(expiresAtIso: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((new Date(expiresAtIso).getTime() - nowMs) / 1000),
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * W05 — Màn chơi mô phỏng thí nghiệm (KHÔNG QUẢNG CÁO, KHÓA AI BẮT BUỘC 100%):
 * - Tải lại trang tự động tiếp tục đúng bước đang chơi.
 * - Hỗ trợ đủ 5 step_type: VIDEO_INTRO, DRAG_DROP_APPARATUS, DRAG_DROP_REAGENT, PREDICT_PHENOMENON, MULTIPLE_CHOICE.
 * - Hiện tượng 2D đúng (visualStateAfter) chỉ diễn sau khi server xác nhận đúng.
 */
export function GamePlayView({ levelId }: { levelId: string }) {
  const router = useRouter();

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [session, setSession] = React.useState<GameSessionDetailDto | null>(null);
  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "locked" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");

  // State tương tác của bước hiện tại
  const [selectedOptionId, setSelectedOptionId] = React.useState<string | null>(
    null,
  );
  const [placements, setPlacements] = React.useState<Record<string, string>>({});
  const [hintText, setHintText] = React.useState<string | null>(null);
  const [lastResult, setLastResult] =
    React.useState<GameAnswerSubmissionResultDto | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [busyHint, setBusyHint] = React.useState(false);
  const [busyAbandon, setBusyAbandon] = React.useState(false);
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  const stepStartedAtRef = React.useRef<number>(Date.now());

  const initSession = React.useCallback(async () => {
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
    const res = await startOrResumeGameSession(token, levelId);
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (res.status === 403) {
        setErrorMessage(res.message);
        setState("locked");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setSession(res.data);
    stepStartedAtRef.current = Date.now();
    setState("ready");
  }, [levelId]);

  React.useEffect(() => {
    void initSession();
  }, [initSession]);

  React.useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentStep = session?.currentStep ?? null;

  const handleSubmitStep = async () => {
    if (!accessToken || !session || !currentStep) return;

    let payload:
      | { acknowledged: true }
      | { placements: Array<{ optionId: string; zone: string }> }
      | { optionId: string };

    if (currentStep.stepType === "VIDEO_INTRO") {
      payload = { acknowledged: true };
    } else if (
      currentStep.stepType === "DRAG_DROP_APPARATUS" ||
      currentStep.stepType === "DRAG_DROP_REAGENT"
    ) {
      const list = Object.entries(placements).map(([optionId, zone]) => ({
        optionId,
        zone,
      }));
      if (list.length === 0) return;
      payload = { placements: list };
    } else {
      if (!selectedOptionId) return;
      payload = { optionId: selectedOptionId };
    }

    setSubmitting(true);
    const res = await submitGameAnswer(accessToken, session.id, {
      stepId: currentStep.id,
      requestId: makeClientRequestId(),
      payload,
      responseTimeMs: Math.max(0, Date.now() - stepStartedAtRef.current),
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMessage(res.message);
      if (res.status === 409) {
        setState("error");
      }
      return;
    }

    setLastResult(res.data);
    // Cập nhật ngay wrongAttemptsCount nếu sai
    if (!res.data.isCorrect) {
      setSession((prev) =>
        prev
          ? { ...prev, wrongAttemptsCount: prev.wrongAttemptsCount + 1 }
          : prev,
      );
    }
  };

  const handleAdvanceAfterCorrect = async () => {
    if (!accessToken || !session || !lastResult) return;

    if (lastResult.sessionStatus === "COMPLETED") {
      router.push(`/games/sessions/${session.id}/result`);
      return;
    }

    const nextRes = await fetchGameSessionDetail(accessToken, session.id);
    if (!nextRes.ok) {
      setErrorMessage(nextRes.message);
      setState("error");
      return;
    }

    setSession(nextRes.data);
    setSelectedOptionId(null);
    setPlacements({});
    setHintText(null);
    setLastResult(null);
    stepStartedAtRef.current = Date.now();
  };

  const handleRequestHint = async () => {
    if (!accessToken || !session) return;
    setBusyHint(true);
    const res = await requestGameHint(accessToken, session.id);
    setBusyHint(false);
    if (res.ok) {
      setHintText(res.data.hintText);
      setSession((prev) =>
        prev ? { ...prev, hintsUsed: res.data.hintsUsed } : prev,
      );
    }
  };

  const handleAbandon = async () => {
    if (!accessToken || !session) return;
    setBusyAbandon(true);
    await abandonGameSession(accessToken, session.id);
    setBusyAbandon(false);
    router.push("/games");
  };

  if (state === "loading") {
    return <LoadingState title="Đang chuẩn bị bàn thí nghiệm mô phỏng..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Vui lòng đăng nhập để chơi trò chơi mô phỏng"
        description="Đăng nhập để mở phiên chơi có chấm điểm từ server, tích lũy sao và mở khóa các màn thí nghiệm tiếp theo."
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

  if (state === "locked") {
    return (
      <ForbiddenState
        title="Màn chơi chưa được mở khóa"
        description={errorMessage}
        action={
          <Link
            href="/games"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Quay lại Sảnh trò chơi
          </Link>
        }
      />
    );
  }

  if (state === "error" || !session || !currentStep) {
    return (
      <ErrorState
        title="Không thể tiếp tục phiên chơi"
        description={
          errorMessage ||
          "Phiên chơi có thể đã hết hạn hoặc bạn đang mở phiên chơi khác."
        }
        onRetry={() => void initSession()}
      />
    );
  }

  // Hiện tượng 2D: chỉ chuyển sang visualStateAfter SAU KHI server xác nhận đúng!
  const activeVisualKey =
    lastResult?.isCorrect && lastResult.visualStateAfter
      ? lastResult.visualStateAfter
      : currentStep.sceneConfig.visualStateBefore;
  const resolvedVisualState = resolveVisualState(activeVisualKey);

  const completedStepsCount = session.stepsSummary.filter(
    (s) => s.completed,
  ).length;
  const progressPct = Math.round(
    ((completedStepsCount + (lastResult?.isCorrect ? 1 : 0)) /
      Math.max(1, session.totalSteps)) *
      100,
  );

  const canSubmit =
    !submitting &&
    !lastResult?.isCorrect &&
    (currentStep.stepType === "VIDEO_INTRO" ||
      ((currentStep.stepType === "DRAG_DROP_APPARATUS" ||
        currentStep.stepType === "DRAG_DROP_REAGENT") &&
        Object.keys(placements).length > 0) ||
      ((currentStep.stepType === "MULTIPLE_CHOICE" ||
        currentStep.stepType === "PREDICT_PHENOMENON") &&
        selectedOptionId !== null));

  return (
    <div className="space-y-5">
      {/* Thanh trạng thái phiên chơi + Khóa AI bắt buộc 100% */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-card)]">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="periwinkle">
              Bước {currentStep.stepOrder} / {session.totalSteps}
            </Badge>
            <Badge variant="danger" className="max-w-full whitespace-normal">
              <Lock className="mr-1 h-3 w-3 shrink-0" aria-hidden="true" />
              Trợ lý AI đang khóa khi chơi (QD-07)
            </Badge>
            <Badge variant="neutral">
              <Clock className="mr-1 h-3 w-3" aria-hidden="true" />
              Còn lại {formatRemainingTime(session.expiresAt, nowMs)}
            </Badge>
          </div>
          <h1 className="text-lg font-extrabold text-[var(--text-ink)] sm:text-xl">
            {session.levelTitle}
          </h1>
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busyAbandon}
          onClick={() => void handleAbandon()}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {busyAbandon ? "Đang thoát..." : "Bỏ dở phiên"}
        </Button>
      </div>

      <ProgressBar
        value={progressPct}
        label={`Tiến độ màn chơi (${completedStepsCount}/${session.totalSteps} bước)`}
        showValue
        tone="mint"
      />

      {session.safetyWarning ? (
        <Alert variant="warning" title="Cảnh báo an toàn phòng thí nghiệm">
          <ShieldAlert className="mr-1 inline h-4 w-4" aria-hidden="true" />
          {session.safetyWarning}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cột trái: Mô phỏng phòng thí nghiệm 2D SVG */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <Experiment2DCanvas
            visualStateKey={activeVisualKey}
            state={resolvedVisualState}
            stepTitle={currentStep.title}
            phenomenonNote={
              lastResult?.isCorrect && lastResult.explanationAfterAnswer
                ? lastResult.explanationAfterAnswer
                : currentStep.instruction
            }
            isPlaying={Boolean(lastResult?.isCorrect)}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Lộ trình {session.totalSteps} bước thí nghiệm
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {session.stepsSummary.map((st) => {
                const isCurrent = st.stepOrder === currentStep.stepOrder;
                return (
                  <div
                    key={st.stepOrder}
                    className={
                      isCurrent
                        ? "flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3 py-2 text-xs font-bold text-[var(--text-ink)]"
                        : st.completed
                          ? "flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-mint)]/50 px-3 py-2 text-xs font-semibold text-[var(--text-ink)]"
                          : "flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-soft)]"
                    }
                  >
                    <span>{st.title}</span>
                    {st.completed ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-[var(--state-leaf)]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>

        {/* Cột phải: Khu vực thao tác / kéo-thả / trắc nghiệm của bước hiện tại */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <Card>
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="periwinkle" className="max-w-full whitespace-normal">
                  {currentStep.stepType}
                </Badge>
                {currentStep.stepXp > 0 ? (
                  <Badge variant="sun">+{currentStep.stepXp} XP (lần 1)</Badge>
                ) : (
                  <Badge variant="neutral">Bước khởi động</Badge>
                )}
              </div>
              <CardTitle className="text-xl">{currentStep.title}</CardTitle>
              <CardDescription className="text-sm text-[var(--text-ink)]">
                {currentStep.instruction}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* 1. Bước VIDEO_INTRO */}
              {currentStep.stepType === "VIDEO_INTRO" ? (
                <div className="space-y-4">
                  {currentStep.sceneConfig.safetyNote ? (
                    <Alert variant="warning" title="Lưu ý an toàn bắt buộc">
                      {currentStep.sceneConfig.safetyNote}
                    </Alert>
                  ) : null}
                  {currentStep.sceneConfig.videoEmbedUrl &&
                  currentStep.sceneConfig.videoWatchUrl ? (
                    <LazyYouTubePlayer
                      title={`Hướng dẫn: ${currentStep.title}`}
                      embedUrl={currentStep.sceneConfig.videoEmbedUrl}
                      watchUrl={currentStep.sceneConfig.videoWatchUrl}
                      channelName="LearnChemix Lab"
                      durationSeconds={null}
                    />
                  ) : null}
                </div>
              ) : null}

              {/* 2. Bước DRAG_DROP_APPARATUS / DRAG_DROP_REAGENT */}
              {(currentStep.stepType === "DRAG_DROP_APPARATUS" ||
                currentStep.stepType === "DRAG_DROP_REAGENT") &&
              currentStep.question ? (
                <div className="space-y-3">
                  <p className="text-sm font-bold text-[var(--text-ink)]">
                    {currentStep.question.promptText}
                  </p>
                  <GameDragDropBoard
                    options={currentStep.question.options}
                    zones={currentStep.sceneConfig.zones ?? []}
                    placements={placements}
                    onChangePlacements={setPlacements}
                    disabled={Boolean(lastResult?.isCorrect) || submitting}
                  />
                </div>
              ) : null}

              {/* 3. Bước PREDICT_PHENOMENON / MULTIPLE_CHOICE */}
              {(currentStep.stepType === "PREDICT_PHENOMENON" ||
                currentStep.stepType === "MULTIPLE_CHOICE") &&
              currentStep.question ? (
                <div className="space-y-3">
                  <p className="text-sm font-bold text-[var(--text-ink)]">
                    {currentStep.question.promptText}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5">
                    {currentStep.question.options.map((opt, idx) => {
                      const chosen = selectedOptionId === opt.id;
                      const letter = String.fromCharCode(65 + idx);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={Boolean(lastResult?.isCorrect) || submitting}
                          onClick={() => setSelectedOptionId(opt.id)}
                          className={
                            chosen
                              ? "flex min-h-[48px] w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-4 py-3 text-left text-sm font-bold text-[var(--text-ink)]"
                              : "flex min-h-[48px] w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-sm text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                          }
                        >
                          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-canvas)] text-xs font-extrabold">
                            {letter}
                          </span>
                          <span className="min-w-0 flex-1 overflow-x-auto">
                            {opt.chemicalFormula ? (
                              <ChemFormula expression={opt.chemicalFormula} />
                            ) : (
                              opt.label
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Gợi ý bước */}
              {hintText ? (
                <Alert variant="info" title="Gợi ý phòng thí nghiệm">
                  {hintText}
                </Alert>
              ) : null}

              {/* Phản hồi từ server sau khi nộp */}
              {lastResult ? (
                <Alert
                  variant={lastResult.isCorrect ? "success" : "danger"}
                  title={
                    lastResult.isCorrect
                      ? lastResult.xpAwardedForStep > 0
                        ? `Chính xác! (+${lastResult.xpAwardedForStep} XP)`
                        : "Đã xác nhận chính xác!"
                      : `Chưa chính xác (Lần thử ${lastResult.attemptNumber})`
                  }
                >
                  <p>{lastResult.feedbackText}</p>
                  {lastResult.isCorrect && lastResult.explanationAfterAnswer ? (
                    <p className="mt-2 border-t border-emerald-200 pt-2 text-xs font-semibold">
                      Giải thích: {lastResult.explanationAfterAnswer}
                    </p>
                  ) : null}
                </Alert>
              ) : null}

              {/* Thanh nút thao tác */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {currentStep.hasHint && !lastResult?.isCorrect ? (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busyHint || Boolean(hintText)}
                    onClick={() => void handleRequestHint()}
                  >
                    <Lightbulb className="h-4 w-4" aria-hidden="true" />
                    {busyHint
                      ? "Đang lấy gợi ý..."
                      : hintText
                        ? "Đã mở gợi ý"
                        : "Xem gợi ý (- sao)"}
                  </Button>
                ) : (
                  <span />
                )}

                {lastResult?.isCorrect ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => void handleAdvanceAfterCorrect()}
                  >
                    {lastResult.sessionStatus === "COMPLETED"
                      ? "Xem kết quả & số sao"
                      : "Sang bước tiếp theo"}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={!canSubmit}
                    onClick={() => void handleSubmitStep()}
                  >
                    {submitting
                      ? "Server đang chấm..."
                      : currentStep.stepType === "VIDEO_INTRO"
                        ? "Đã hiểu & Bắt đầu thí nghiệm"
                        : currentStep.stepType === "DRAG_DROP_APPARATUS" ||
                            currentStep.stepType === "DRAG_DROP_REAGENT"
                          ? "Kiểm tra thao tác"
                          : "Nộp đáp án"}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

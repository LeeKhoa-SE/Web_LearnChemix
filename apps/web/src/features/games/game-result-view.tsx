"use client";

import * as React from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Star,
  Unlock,
} from "lucide-react";
import type { GameSessionResultDto } from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from "@learnchemix/ui";
import { fetchGameSessionResult } from "@/lib/api-client/games";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

/**
 * W06 — Trang Kết quả Trò chơi (KHÔNG QUẢNG CÁO, KHÔNG THƯỞNG TỐC ĐỘ theo QD-16).
 */
export function GameResultView({ sessionId }: { sessionId: string }) {
  const [result, setResult] = React.useState<GameSessionResultDto | null>(null);
  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "forbidden" | "error" | "ready"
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

    const res = await fetchGameSessionResult(token, sessionId);
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (res.status === 403) {
        setErrorMessage(res.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setResult(res.data);
    setState("ready");
  }, [sessionId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") {
    return <LoadingState title="Đang tải bảng tổng kết kết quả thí nghiệm..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để xem kết quả phiên chơi"
        description="Kết quả phiên chơi chỉ hiển thị cho chính chủ tài khoản."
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

  if (state === "forbidden") {
    return (
      <ForbiddenState
        title="Không có quyền xem kết quả phiên này"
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

  if (state === "error" || !result) {
    return (
      <ErrorState
        title="Không thể tải kết quả trò chơi"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="items-center text-center">
          <Badge variant={result.status === "COMPLETED" ? "mint" : "sun"}>
            {result.status === "COMPLETED"
              ? "Hoàn thành màn thí nghiệm"
              : `Phiên kết thúc (${result.status})`}
          </Badge>
          <CardTitle className="mt-2 text-2xl sm:text-3xl">
            {result.levelTitle}
          </CardTitle>
          <CardDescription>
            Chấm điểm theo độ chính xác và số gợi ý đã dùng (không tính thưởng
            tốc độ để học sinh quan sát kỹ hiện tượng).
          </CardDescription>

          <div
            className="mt-4 flex items-center justify-center gap-2"
            aria-label={`Đạt ${result.starsEarned} trên 3 sao`}
          >
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                className={
                  n <= result.starsEarned
                    ? "h-10 w-10 fill-[var(--state-sun)] text-[var(--state-sun)]"
                    : "h-10 w-10 text-[var(--border-subtle)]"
                }
                aria-hidden="true"
              />
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center">
              <p className="text-xs font-semibold text-[var(--text-soft)]">
                XP lượt này
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--brand-periwinkle)]">
                {result.earnedXp} XP
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center">
              <p className="text-xs font-semibold text-[var(--text-soft)]">
                XP cộng mới (QD-05)
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--state-leaf)]">
                +{result.xpDeltaAwarded} XP
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center">
              <p className="text-xs font-semibold text-[var(--text-soft)]">
                Lỗi / Gợi ý
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--text-ink)]">
                {result.wrongAttemptsCount} / {result.hintsUsed}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center">
              <p className="text-xs font-semibold text-[var(--text-soft)]">
                Thời gian quan sát
              </p>
              <p className="mt-1 inline-flex items-center gap-1 text-xl font-extrabold text-[var(--text-ink)]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {result.durationSeconds}s
              </p>
            </div>
          </div>

          {result.status === "COMPLETED" && result.xpDeltaAwarded === 0 ? (
            <Alert variant="info" title="Chống cày điểm XP khi chơi lại">
              Kỷ lục hiện tại của bạn ở màn này là{" "}
              <strong>{result.bestXp} XP</strong>. Khi chơi lại, hệ thống chỉ cộng
              phần chênh lệch XP vượt kỷ lục cũ.
            </Alert>
          ) : null}

          {result.unlockedNextLevels.length > 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-[var(--tint-mint)] p-4">
              <p className="flex items-center gap-2 text-sm font-extrabold text-[var(--text-ink)]">
                <Unlock className="h-4 w-4 text-[var(--state-leaf)]" aria-hidden="true" />
                Chúc mừng! Bạn vừa mở khóa màn thí nghiệm mới:
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {result.unlockedNextLevels.map((lvl) => (
                  <Link
                    key={lvl.id}
                    href={`/games/${lvl.id}/play`}
                    className="inline-flex min-h-[44px] max-w-full items-center gap-2 break-words rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Chơi ngay: {lvl.title}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              href={`/games/${result.gameLevelId}/play`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Chơi lại màn này
            </Link>
            <Link
              href="/games"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              <Award className="h-4 w-4" aria-hidden="true" />
              Về Sảnh trò chơi
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Xem lại chi tiết các bước & giải thích khoa học */}
      <Card>
        <CardHeader>
          <CardTitle>Xem lại từng bước thí nghiệm &amp; giải thích</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {result.reviewSteps.map((st) => (
            <div
              key={st.stepOrder}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-extrabold text-[var(--text-ink)]">
                  {st.solved ? (
                    <CheckCircle2
                      className="h-4 w-4 text-[var(--state-leaf)]"
                      aria-hidden="true"
                    />
                  ) : null}
                  {st.title}
                </p>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">{st.attempts} lần nộp</Badge>
                  <Badge variant="periwinkle">+{st.xpEarned} XP</Badge>
                </div>
              </div>
              {st.promptText ? (
                <p className="mt-1.5 text-xs font-semibold text-[var(--text-soft)]">
                  Yêu cầu: {st.promptText}
                </p>
              ) : null}
              {st.explanationAfterAnswer ? (
                <p className="mt-2 rounded-lg bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-ink)]">
                  <strong>Giải thích:</strong> {st.explanationAfterAnswer}
                </p>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

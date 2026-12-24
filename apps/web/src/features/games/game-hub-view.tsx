"use client";

import * as React from "react";
import Link from "next/link";
import {
  Clock,
  Gamepad2,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Star,
} from "lucide-react";
import type {
  ActiveGameSessionSummaryDto,
  GameDifficulty,
  GameLevelListItemDto,
  GradeCode,
  GradeDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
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
  Select,
} from "@learnchemix/ui";
import { DynamicSafeAdBanner } from "@/components/dynamic-safe-ad-banner";
import { fetchGrades } from "@/lib/api-client/auth";
import {
  abandonGameSession,
  fetchActiveGameSession,
  fetchGameLevels,
} from "@/lib/api-client/games";
import { fetchMyMonetization } from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

const DIFFICULTY_LABEL: Record<
  GameDifficulty,
  { text: string; variant: "mint" | "sun" | "danger" }
> = {
  EASY: { text: "Cơ bản", variant: "mint" },
  MEDIUM: { text: "Trung bình", variant: "sun" },
  HARD: { text: "Thử thách", variant: "danger" },
};

export function GameHubView() {
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [levels, setLevels] = React.useState<GameLevelListItemDto[]>([]);
  const [activeSession, setActiveSession] =
    React.useState<ActiveGameSessionSummaryDto | null>(null);
  const [accessToken, setAccessToken] = React.useState<string | null>(null);

  const [selectedGrade, setSelectedGrade] = React.useState<GradeCode | "">("");
  const [selectedDifficulty, setSelectedDifficulty] = React.useState<
    GameDifficulty | ""
  >("");
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [busyAbandon, setBusyAbandon] = React.useState(false);
  const [adFree, setAdFree] = React.useState(false);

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

    const [gradesRes, levelsRes, activeRes, monRes] = await Promise.all([
      fetchGrades(),
      fetchGameLevels(token, {
        page: 1,
        limit: 24,
        gradeCode: selectedGrade || undefined,
        difficulty: selectedDifficulty || undefined,
        search: appliedSearch || undefined,
      }),
      fetchActiveGameSession(token),
      fetchMyMonetization(token),
    ]);

    if (gradesRes.ok) {
      setGrades(gradesRes.data);
    }
    if (monRes.ok) {
      setAdFree(monRes.data.adFree);
    }

    if (!levelsRes.ok) {
      if (levelsRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(levelsRes.message);
      setState("error");
      return;
    }

    setLevels(levelsRes.data);
    setActiveSession(activeRes.ok ? activeRes.data : null);
    setState("ready");
  }, [selectedGrade, selectedDifficulty, appliedSearch]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleAbandonActive = async () => {
    if (!accessToken || !activeSession) return;
    setBusyAbandon(true);
    await abandonGameSession(accessToken, activeSession.sessionId);
    setBusyAbandon(false);
    await load();
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải sảnh trò chơi mô phỏng Hóa học..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để vào Sảnh trò chơi mô phỏng thí nghiệm"
        description="Thực hành kéo-thả dụng cụ và hóa chất, dự đoán hiện tượng Hóa học, nhận 1–3 sao và mở khóa các màn thử thách lớp 8–12."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/login?next=/games"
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
        title="Không thể tải danh sách trò chơi"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const completedCount = levels.filter((l) => l.bestStars > 0).length;
  const totalBestXp = levels.reduce((acc, l) => acc + l.bestXp, 0);

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-[var(--text-soft)]">
        <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
          Trang chủ
        </Link>{" "}
        / <span className="font-bold text-[var(--text-ink)]">Trò chơi mô phỏng</span>
      </p>

      {/* Hero W28 nền tím #5148C9 chuẩn Figma (114:2556) */}
      <section className="rounded-[20px] bg-[var(--brand-periwinkle)] p-6 text-white shadow-[var(--shadow-card)] sm:p-7">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <span className="inline-flex max-w-full w-fit items-center rounded-full bg-[var(--tint-butter)] px-3.5 py-1 text-left text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-ink)]">
              Học qua chơi · Mô phỏng 2D kéo-thả &amp; trắc nghiệm
            </span>
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold sm:text-[30px]">
              Sảnh trò chơi phòng thí nghiệm Hóa học
            </h1>
            <p className="text-sm leading-relaxed text-white/85">
              Vượt qua từng bước thí nghiệm 2D để mở khóa màn tiếp theo, cộng
              điểm XP xác minh từ server và đua top toàn server hoặc nhóm lớp.
            </p>
          </div>

          <div className="w-full min-w-0 rounded-2xl bg-white/14 p-4 backdrop-blur-xs lg:w-auto lg:min-w-[250px]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">
              Tiến độ chinh phục
            </p>
            <p className="mt-1 font-[family-name:var(--font-heading)] text-xl font-extrabold">
              {completedCount} / {levels.length} màn đã qua ·{" "}
              {totalBestXp.toLocaleString("vi-VN")} XP
            </p>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-white/85">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              AI tạm khóa trong khi chơi để đảm bảo công bằng
            </p>
          </div>
        </div>
      </section>

      {/* Thanh lọc pill + nút Tạo phòng chơi nhóm chuẩn Figma W28 */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-[var(--shadow-card)] sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Lọc màn chơi theo khối lớp"
          >
            <button
              type="button"
              onClick={() => setSelectedGrade("")}
              className={
                selectedGrade === ""
                  ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                  : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Tất cả màn ({levels.length})
            </button>
            {grades.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGrade(g.code)}
                className={
                  selectedGrade === g.code
                    ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                    : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
                }
              >
                {g.name}
              </button>
            ))}
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedSearch(searchInput.trim());
              }}
              className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap"
            >
              <Select
                aria-label="Lọc theo độ khó"
                value={selectedDifficulty}
                onChange={(e) =>
                  setSelectedDifficulty(e.target.value as GameDifficulty | "")
                }
                className="w-full sm:w-[150px]"
              >
                <option value="">Độ khó: Tất cả</option>
                <option value="EASY">Cơ bản</option>
                <option value="MEDIUM">Trung bình</option>
                <option value="HARD">Thử thách</option>
              </Select>
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
                <Input
                  aria-label="Tìm màn chơi"
                  placeholder="Tìm màn..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="min-w-0 flex-1 rounded-full sm:w-[150px]"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  aria-label="Tìm kiếm màn chơi"
                  className="shrink-0"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </form>
            <Link
              href="/groups"
              className="inline-flex min-h-[40px] w-full items-center justify-center rounded-xl bg-[var(--tint-periwinkle)] px-4 py-2 text-xs font-extrabold text-[var(--brand-periwinkle)] hover:opacity-90 sm:w-auto"
            >
              Tạo phòng chơi nhóm →
            </Link>
          </div>
        </div>
      </div>

      {activeSession ? (
        <Alert
          variant="warning"
          title={`Bạn đang có phiên chơi dang dở: ${activeSession.levelTitle}`}
        >
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              Đang dừng ở <strong>Bước {activeSession.currentStepOrder} / {activeSession.totalSteps}</strong>. Mỗi tài khoản chỉ mở 1 phiên chơi tại một thời điểm.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/games/${activeSession.gameLevelId}/play`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-xs font-bold text-white"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Tiếp tục chơi ngay
              </Link>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busyAbandon}
                onClick={() => void handleAbandonActive()}
              >
                {busyAbandon ? "Đang hủy..." : "Bỏ dở phiên này"}
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      {levels.length === 0 ? (
        <EmptyState
          title="Chưa có màn chơi nào phù hợp"
          description="Thử chọn khối lớp hoặc xóa từ khóa tìm kiếm."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {levels.map((lvl) => {
            const diff = DIFFICULTY_LABEL[lvl.difficulty];
            const maxTotalXp = lvl.baseXp + lvl.maxStepXp;
            return (
              <Card
                key={lvl.id}
                className={
                  lvl.isUnlocked
                    ? "flex h-full flex-col justify-between"
                    : "flex h-full flex-col justify-between opacity-85"
                }
              >
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="periwinkle">Màn {lvl.unlockOrder}</Badge>
                      <Badge variant="neutral">{lvl.grade.name}</Badge>
                      <Badge variant={diff.variant}>{diff.text}</Badge>
                    </div>
                    {!lvl.isUnlocked ? (
                      <Badge variant="danger">
                        <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                        Đang khóa
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle className="text-lg leading-snug">
                    {lvl.title}
                  </CardTitle>
                  <CardDescription className="line-clamp-3">
                    {lvl.description}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <div
                      className="flex items-center gap-1"
                      aria-label={`Thành tích tốt nhất: ${lvl.bestStars} trên 3 sao`}
                    >
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={
                            n <= lvl.bestStars
                              ? "h-4 w-4 fill-[var(--state-sun)] text-[var(--state-sun)]"
                              : "h-4 w-4 text-[var(--border-subtle)]"
                          }
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <span className="text-xs font-extrabold text-[var(--brand-periwinkle)]">
                      Tốt nhất: {lvl.bestXp} / {maxTotalXp} XP
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[var(--text-soft)]">
                    <span className="inline-flex items-center gap-1">
                      <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {lvl.stepCount} bước tương tác
                    </span>
                    {lvl.timeLimitSeconds ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {Math.round(lvl.timeLimitSeconds / 60)} phút
                      </span>
                    ) : null}
                  </div>

                  {!lvl.isUnlocked && lvl.prerequisiteTitle ? (
                    <p className="flex items-start gap-1.5 rounded-xl bg-[var(--tint-butter)] px-3 py-2 text-xs font-semibold text-[var(--text-ink)]">
                      <Lock
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      Hoàn thành <strong>{lvl.prerequisiteTitle}</strong> để mở
                      khóa.
                    </p>
                  ) : null}

                  {lvl.safetyWarning ? (
                    <p className="line-clamp-2 flex items-start gap-1.5 text-xs font-medium text-amber-800">
                      <ShieldAlert
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{lvl.safetyWarning}</span>
                    </p>
                  ) : null}
                </CardContent>

                <CardFooter>
                  {lvl.isUnlocked ? (
                    <Link
                      href={`/games/${lvl.id}/play`}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2.5 text-sm font-bold text-white hover:opacity-95"
                    >
                      {lvl.activeSessionId ? (
                        <>
                          <Play className="h-4 w-4" aria-hidden="true" />
                          Tiếp tục phiên đang chơi
                        </>
                      ) : lvl.attemptsCount > 0 ? (
                        <>
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          Chơi lại để cải thiện sao
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" aria-hidden="true" />
                          Bắt đầu chơi
                        </>
                      )}
                    </Link>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      disabled
                    >
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      Chưa mở khóa
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* Slot quảng cáo giáo dục an toàn đúng vị trí QD-23 (KHÔNG bao giờ hiển thị trong lúc chơi W05) */}
      <DynamicSafeAdBanner slot="GAME_HUB_BOTTOM" isPremiumUser={adFree} />
    </div>
  );
}

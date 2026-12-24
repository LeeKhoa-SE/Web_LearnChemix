"use client";

import * as React from "react";
import Link from "next/link";
import { Award, Flame, ShieldCheck, Trophy } from "lucide-react";
import type {
  GlobalLeaderboardResponseDto,
  GradeCode,
  GradeDto,
  GroupLeaderboardResponseDto,
  LeaderboardPeriod,
  LeaderboardSnapshotItemDto,
  StudyGroupSummaryDto,
} from "@learnchemix/api-contracts";
import {
  Avatar,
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
  LoadingState,
  Select,
} from "@learnchemix/ui";
import { fetchGrades } from "@/lib/api-client/auth";
import {
  fetchGroupLeaderboard,
  fetchLeaderboardSnapshots,
} from "@/lib/api-client/groups-realtime";
import { fetchMyGroups } from "@/lib/api-client/groups-teachers";
import { fetchGlobalLeaderboard } from "@/lib/api-client/leaderboard";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

/**
 * W21 — Bảng xếp hạng toàn server (Redis Sorted Sets):
 * - Chỉ hiển thị displayName, avatar, khối lớp (KHÔNG tên lớp cụ thể, KHÔNG email — QD-24).
 * - Bằng điểm XP: người đạt mốc trước xếp trên (tie-break Redis).
 * - Có thẻ "Hạng của bạn" và cảnh báo rõ nếu đang tắt showOnGlobalLeaderboard.
 */
export function LeaderboardView() {
  const [period, setPeriod] = React.useState<LeaderboardPeriod>("weekly");
  const [gradeCode, setGradeCode] = React.useState<GradeCode | "">("");
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [board, setBoard] = React.useState<GlobalLeaderboardResponseDto | null>(
    null,
  );
  const [myGroups, setMyGroups] = React.useState<StudyGroupSummaryDto[]>([]);
  const [selectedGroupId, setSelectedGroupId] = React.useState("");
  const [groupBoard, setGroupBoard] =
    React.useState<GroupLeaderboardResponseDto | null>(null);
  const [loadingGroupBoard, setLoadingGroupBoard] = React.useState(false);
  const [snapshots, setSnapshots] = React.useState<
    LeaderboardSnapshotItemDto[]
  >([]);
  const [accessToken, setAccessToken] = React.useState<string | null>(null);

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
    const [gradesRes, lbRes, groupsRes, snapRes] = await Promise.all([
      fetchGrades(),
      fetchGlobalLeaderboard(token, {
        period,
        gradeCode: gradeCode || undefined,
        page,
        limit: 20,
      }),
      fetchMyGroups(token),
      fetchLeaderboardSnapshots(token, { scope: "GLOBAL", limit: 10 }),
    ]);

    if (gradesRes.ok) {
      setGrades(gradesRes.data);
    }
    if (groupsRes.ok) {
      setMyGroups(groupsRes.data);
      if (groupsRes.data[0] && !selectedGroupId) {
        setSelectedGroupId(groupsRes.data[0].id);
      }
    }
    if (snapRes.ok) {
      setSnapshots(snapRes.data);
    }

    if (!lbRes.ok) {
      if (lbRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(lbRes.message);
      setState("error");
      return;
    }

    setBoard(lbRes.data);
    setTotalPages(lbRes.meta?.totalPages ?? 1);
    setState("ready");
  }, [period, gradeCode, page]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    if (!accessToken || !selectedGroupId) {
      setGroupBoard(null);
      setLoadingGroupBoard(false);
      return;
    }
    let active = true;
    setLoadingGroupBoard(true);
    void fetchGroupLeaderboard(accessToken, selectedGroupId)
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setGroupBoard(res.data);
        } else {
          setGroupBoard(null);
        }
        setLoadingGroupBoard(false);
      })
      .catch(() => {
        if (active) {
          setGroupBoard(null);
          setLoadingGroupBoard(false);
        }
      });
    return () => {
      active = false;
    };
  }, [accessToken, selectedGroupId]);

  if (state === "loading") {
    return <LoadingState title="Đang tải Bảng xếp hạng toàn server..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để xem Bảng xếp hạng Hóa học toàn server"
        description="Thi đua tích lũy XP an toàn theo tuần và toàn thời gian (chỉ hiển thị tên hiển thị, khối lớp, chuỗi ngày học và XP)."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/login?next=/leaderboard"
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

  if (state === "error" || !board) {
    return (
      <ErrorState
        title="Không thể tải Bảng xếp hạng"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const topThree = page === 1 ? board.entries.slice(0, 3) : [];
  // Sắp xếp hiển thị Podium trên desktop theo đúng Figma W21: Trái #2, Giữa #1, Phải #3
  const podiumEntries =
    topThree.length === 3
      ? [topThree[1]!, topThree[0]!, topThree[2]!]
      : topThree;

  const hasRank = board.me.isListed && board.me.rank !== null && board.me.xp > 0;
  const isPrivacyHidden =
    !board.me.isListed &&
    Boolean(board.me.reasonIfUnlisted?.includes("Cài đặt tài khoản"));
  const isAccountInactive =
    !board.me.isListed &&
    Boolean(board.me.reasonIfUnlisted?.includes("trạng thái hoạt động"));
  const isProfileTermsIncomplete =
    !board.me.isListed &&
    Boolean(
      board.me.reasonIfUnlisted &&
        /(hoàn thiện hồ sơ|điều khoản)/iu.test(board.me.reasonIfUnlisted),
    );
  const isNewOrUnranked =
    !hasRank &&
    !isPrivacyHidden &&
    !isAccountInactive &&
    !isProfileTermsIncomplete;
  const unrankedReason =
    board.me.reasonIfUnlisted ??
    "Hãy hoàn thành bài học hoặc màn chơi đầu tiên để ghi danh lên bảng xếp hạng!";

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-[var(--text-soft)]">
        <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
          Trang chủ
        </Link>{" "}
        / <span className="font-bold text-[var(--text-ink)]">Bảng xếp hạng</span>
      </p>

      {/* Header sạch không đóng hộp chuẩn Figma W21 (104:1873) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[32px]">
            Bảng xếp hạng học tập · Kỳ {board.periodKey}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-soft)]">
            Theo dõi thành tích toàn server hoặc theo nhóm học tập — chỉ hiển
            thị tên hiển thị, khối lớp, chuỗi và XP (không lộ email hay tên lớp
            cụ thể).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-xs">
            <button
              type="button"
              onClick={() => {
                setPeriod("weekly");
                setPage(1);
              }}
              className={
                period === "weekly"
                  ? "min-h-[36px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1 text-xs font-extrabold text-white"
                  : "min-h-[36px] cursor-pointer rounded-full px-4 py-1 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Tuần này
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriod("all");
                setPage(1);
              }}
              className={
                period === "all"
                  ? "min-h-[36px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1 text-xs font-extrabold text-white"
                  : "min-h-[36px] cursor-pointer rounded-full px-4 py-1 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Toàn thời gian
            </button>
          </div>
          <Link
            href="/account"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--tint-periwinkle)]"
          >
            <ShieldCheck className="h-4 w-4 text-[var(--brand-mint)]" aria-hidden="true" />
            Quyền riêng tư BXH
          </Link>
        </div>
      </div>

      {/* Bộ lọc khối lớp dạng pill */}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Lọc bảng xếp hạng theo khối lớp"
      >
        <button
          type="button"
          onClick={() => {
            setGradeCode("");
            setPage(1);
          }}
          className={
            gradeCode === ""
              ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
              : "min-h-[38px] cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
          }
        >
          Tất cả khối lớp
        </button>
        {grades.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => {
              setGradeCode(g.code);
              setPage(1);
            }}
            className={
              gradeCode === g.code
                ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                : "min-h-[38px] cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
            }
          >
            {g.name}
          </button>
        ))}
      </div>

      {/* Podium Top 3 màu pastel chuẩn Figma W21 (#2 tím nhạt · #1 vàng bơ · #3 xanh mint) */}
      {podiumEntries.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {podiumEntries.map((entry) => {
            const podiumStyle =
              entry.rank === 1
                ? {
                    card: "border border-[#F5DDA0] bg-[var(--tint-butter)]",
                    pillText: "text-[var(--brand-coral)]",
                    pillLabel: "#1 · DẪN ĐẦU",
                    avatarTone: "coral" as const,
                  }
                : entry.rank === 2
                  ? {
                      card: "border border-[#DDD7FB] bg-[var(--tint-periwinkle)]",
                      pillText: "text-[var(--brand-periwinkle)]",
                      pillLabel: "#2",
                      avatarTone: "periwinkle" as const,
                    }
                  : {
                      card: "border border-[#C2EAD4] bg-[var(--tint-mint)]",
                      pillText: "text-[var(--brand-mint)]",
                      pillLabel: "#3",
                      avatarTone: "mint" as const,
                    };

            return (
              <div
                key={entry.userId}
                className={`flex flex-col items-center rounded-[20px] px-5 py-6 text-center shadow-[var(--shadow-card)] ${podiumStyle.card}`}
              >
                <span
                  className={`inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-extrabold shadow-xs ${podiumStyle.pillText}`}
                >
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  {podiumStyle.pillLabel}
                </span>
                <div className="mt-3">
                  <Avatar
                    displayName={entry.displayName}
                    size="lg"
                    tone={podiumStyle.avatarTone}
                  />
                </div>
                <h2 className="mt-3 text-base font-extrabold text-[var(--text-ink)]">
                  {entry.displayName}
                </h2>
                <p className="mt-0.5 text-xs font-semibold text-[var(--text-soft)]">
                  {entry.gradeName ?? "Học sinh LearnChemix"} · Chuỗi{" "}
                  {entry.currentStreakDays} ngày
                </p>
                <p className="mt-2 font-[family-name:var(--font-heading)] text-xl font-extrabold text-[var(--brand-periwinkle)]">
                  {entry.xp.toLocaleString("vi-VN")} XP
                </p>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Thẻ Hạng của chính người xem */}
      <Card className="border-[var(--brand-periwinkle)]/40 bg-[var(--tint-periwinkle)]/40">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span
              aria-label={hasRank ? `Hạng ${board.me.rank}` : "Chưa có hạng"}
              className={
                hasRank
                  ? "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-periwinkle)] text-base font-extrabold text-white"
                  : "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-base font-extrabold text-[var(--text-soft)]"
              }
            >
              {hasRank ? `#${board.me.rank}` : "—"}
            </span>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-extrabold text-[var(--text-ink)]">
                  Thứ hạng của bạn (
                  {period === "weekly" ? "Tuần này" : "Toàn thời gian"})
                </p>
                {!hasRank ? (
                  isPrivacyHidden ? (
                    <Badge variant="sun">Đang ẩn trên BXH</Badge>
                  ) : isProfileTermsIncomplete ? (
                    <Badge variant="sun">Cần hoàn thiện hồ sơ</Badge>
                  ) : isAccountInactive ? (
                    <Badge variant="neutral">Chưa đủ điều kiện</Badge>
                  ) : (
                    <Badge variant="neutral">Chưa có hạng</Badge>
                  )
                ) : null}
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-soft)]">
                {hasRank
                  ? `Bạn đang xếp hạng #${board.me.rank} với ${board.me.xp.toLocaleString("vi-VN")} XP.`
                  : isPrivacyHidden ||
                      isAccountInactive ||
                      isProfileTermsIncomplete
                    ? board.me.reasonIfUnlisted
                    : `${
                        board.me.xp === 0
                          ? "Bạn hiện có 0 XP và chưa có hạng trong kỳ này. "
                          : "Bạn chưa có hạng trong kỳ này. "
                      }${unrankedReason}`}
              </p>
              {isPrivacyHidden ? (
                <Link
                  href="/account"
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]/40"
                >
                  Mở cài đặt BXH
                </Link>
              ) : isProfileTermsIncomplete ? (
                <Link
                  href="/account"
                  className="inline-flex min-h-[36px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-3 py-1.5 text-xs font-bold text-white hover:opacity-95"
                >
                  Hoàn thiện hồ sơ
                </Link>
              ) : isNewOrUnranked ? (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <Link
                    href="/lessons"
                    className="inline-flex min-h-[36px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-3 py-1.5 text-xs font-bold text-white hover:opacity-95"
                  >
                    Học bài đầu tiên
                  </Link>
                  <Link
                    href="/games"
                    className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                  >
                    Chơi màn mô phỏng
                  </Link>
                </div>
              ) : null}
            </div>
          </div>

          {!isProfileTermsIncomplete ? (
            <Badge variant="periwinkle" className="shrink-0">
              <Trophy className="mr-1 h-3 w-3" aria-hidden="true" />
              {board.me.xp.toLocaleString("vi-VN")} XP
            </Badge>
          ) : null}
        </CardContent>
      </Card>

      {/* Danh sách chi tiết */}
      {board.entries.length === 0 ? (
        <EmptyState
          title="Chưa có học sinh nào trên bảng xếp hạng kỳ này"
          description="Hãy hoàn thành bài học hoặc màn chơi mô phỏng đầu tiên để trở thành người dẫn đầu!"
          action={
            <Link
              href="/games"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
            >
              Vào Sảnh trò chơi ngay
            </Link>
          }
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Danh sách xếp hạng chi tiết</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {board.entries.map((entry) => (
              <div
                key={entry.userId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-sm font-extrabold text-[var(--brand-periwinkle)]">
                    #{entry.rank}
                  </span>
                  <Avatar displayName={entry.displayName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-ink)]">
                      {entry.displayName}
                    </p>
                    <p className="text-xs text-[var(--text-soft)]">
                      {entry.gradeName ?? "Chưa chọn khối"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant="coral">
                    <Flame className="mr-1 h-3 w-3" aria-hidden="true" />
                    {entry.currentStreakDays} ngày
                  </Badge>
                  <Badge variant="periwinkle">
                    {entry.xp.toLocaleString("vi-VN")} XP
                  </Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-[var(--text-soft)]">
          Trang {page} / {totalPages}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Trang trước
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Trang sau
          </Button>
        </div>
      </div>

      {/* Bảng xếp hạng Nhóm & Lịch sử vinh danh (Lát 3.1) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Bảng xếp hạng theo Nhóm học</CardTitle>
            <CardDescription>
              Xếp hạng thành viên theo điểm XP kiếm được trong nhóm (`lb:group`).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {myGroups.length === 0 ? (
              <EmptyState
                title="Bạn chưa tham gia nhóm học nào"
                description="Tham gia hoặc tạo nhóm học để thi đua XP cùng bạn bè trong nhóm."
              />
            ) : (
              <>
                <Select
                  aria-label="Chọn nhóm học để xem bảng xếp hạng"
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                >
                  {myGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.codeBadge})
                    </option>
                  ))}
                </Select>
                {loadingGroupBoard ? (
                  <p className="text-xs text-[var(--text-soft)]">
                    Đang tải bảng xếp hạng nhóm...
                  </p>
                ) : groupBoard ? (
                  <>
                    {groupBoard.self ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--brand-periwinkle)]/30 bg-[var(--tint-periwinkle)]/35 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[var(--text-ink)]">
                            {groupBoard.self.isListed &&
                            groupBoard.self.rank !== null &&
                            groupBoard.self.xp > 0
                              ? `Hạng của bạn trong nhóm: #${groupBoard.self.rank}`
                              : "Hạng của bạn trong nhóm: Chưa có hạng"}
                          </p>
                          {!(
                            groupBoard.self.isListed &&
                            groupBoard.self.rank !== null &&
                            groupBoard.self.xp > 0
                          ) ? (
                            <p className="mt-0.5 text-[11px] text-[var(--text-soft)]">
                              {groupBoard.self.reasonIfUnlisted ??
                                "Hãy tham gia phòng chơi nhóm để ghi điểm XP đầu tiên trong nhóm này!"}
                            </p>
                          ) : null}
                        </div>
                        <Badge variant="periwinkle" className="shrink-0">
                          {groupBoard.self.xp.toLocaleString("vi-VN")} XP
                        </Badge>
                      </div>
                    ) : null}

                    {groupBoard.entries.length > 0 ? (
                      <div className="space-y-2">
                        {groupBoard.entries.slice(0, 10).map((entry) => (
                          <div
                            key={entry.userId}
                            className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="w-6 shrink-0 text-xs font-extrabold text-[var(--brand-periwinkle)]">
                                #{entry.rank}
                              </span>
                              <Avatar displayName={entry.displayName} size="sm" />
                              <span className="truncate text-xs font-bold text-[var(--text-ink)]">
                                {entry.displayName}
                              </span>
                            </div>
                            <Badge variant="sun" className="shrink-0">
                              {entry.xp} XP
                            </Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-soft)]">
                        Nhóm này chưa phát sinh điểm XP phòng chơi nhóm.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-[var(--text-soft)]">
                    Nhóm này chưa phát sinh điểm XP phòng chơi nhóm.
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Lịch sử vinh danh định kỳ (Snapshots)
            </CardTitle>
            <CardDescription>
              Lưu giữ thành tích top học sinh theo tuần từ bảng{" "}
              <code>leaderboard_snapshots</code>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {snapshots.length === 0 ? (
              <EmptyState
                title="Chưa có kỳ chốt vinh danh"
                description="Hệ thống Worker tự động chốt bảng vinh danh tuần theo múi giờ Việt Nam."
              />
            ) : (
              <div className="space-y-2">
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 text-xs font-extrabold text-[var(--brand-mint-deep)]">
                        #{snap.rankPosition}
                      </span>
                      <Avatar displayName={snap.displayName} size="sm" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-ink)]">
                          {snap.displayName}
                        </p>
                        <p className="text-[11px] text-[var(--text-soft)]">
                          Kỳ {snap.periodKey}
                        </p>
                      </div>
                    </div>
                    <Badge variant="periwinkle">{snap.xpScore} XP</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

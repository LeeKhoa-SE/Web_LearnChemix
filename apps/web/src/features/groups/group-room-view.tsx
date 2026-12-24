"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Crown,
  LogOut,
  Play,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  SOCKET_EVENTS,
  type CurrentUserDto,
  type GroupGameRoomStateDto,
  type GroupRoomStepResolutionDto,
  type GroupRoomVoteTallyDto,
} from "@learnchemix/api-contracts";
import { resolveVisualState } from "@learnchemix/shared-validation";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Experiment2DCanvas,
  ForbiddenState,
  LoadingState,
  ProgressBar,
} from "@learnchemix/ui";
import { io as createSocketClient, type Socket } from "socket.io-client";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import {
  castGroupRoomVote,
  fetchGroupRoomState,
  joinGroupRoom,
  leaveGroupRoom,
  resolveGroupRoomStep,
  startGroupRoom,
} from "@/lib/api-client/groups-realtime";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function getRealtimeOrigin(): string {
  const apiUrl =
    process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}

export interface GroupRoomViewProps {
  groupId: string;
  roomId: string;
}

/**
 * W13 — Phòng chơi nhóm trực tuyến đồng bộ qua Socket.IO:
 * - Không bao giờ hiển thị quảng cáo (`QD-23`).
 * - Trợ lý AI tự động bị khóa trên server cho mọi thành viên khi phòng đang `PLAYING`.
 * - Chốt đáp án theo đa số phiếu, hòa ưu tiên chủ phòng (`QD-17`), không lộ đáp án trước khi chốt.
 */
export function GroupRoomView({ groupId, roomId }: GroupRoomViewProps) {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<CurrentUserDto | null>(null);
  const [roomState, setRoomState] =
    React.useState<GroupGameRoomStateDto | null>(null);
  const [lastResolution, setLastResolution] =
    React.useState<GroupRoomStepResolutionDto | null>(null);
  const [secondsLeft, setSecondsLeft] = React.useState<number>(60);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "forbidden" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");

  const socketRef = React.useRef<Socket | null>(null);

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
    const [meRes, joinRes] = await Promise.all([
      fetchCurrentUser(token),
      joinGroupRoom(token, roomId),
    ]);

    if (meRes.ok) setUser(meRes.data);
    if (!joinRes.ok) {
      if (joinRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (joinRes.status === 403) {
        setErrorMessage(joinRes.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(joinRes.message);
      setState("error");
      return;
    }

    setRoomState(joinRes.data);
    setState("ready");
  }, [roomId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Đồng hồ đếm ngược 60s cho mỗi bước chơi nhóm (QD-17)
  React.useEffect(() => {
    if (!roomState?.stepDeadlineAt || roomState.status !== "PLAYING") return;
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.ceil(
          (new Date(roomState.stepDeadlineAt!).getTime() - Date.now()) / 1000,
        ),
      );
      setSecondsLeft(diff);
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [roomState?.stepDeadlineAt, roomState?.status]);

  // Socket.IO realtime sync + reconnect snapshot theo stateVersion
  React.useEffect(() => {
    if (state !== "ready" || !accessToken) return;
    const socket = createSocketClient(`${getRealtimeOrigin()}/realtime`, {
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      socket.emit(SOCKET_EVENTS.ROOM_JOIN, { roomId });
      socket.emit(SOCKET_EVENTS.ROOM_SNAPSHOT, { roomId });
    });

    socket.on(SOCKET_EVENTS.ROOM_STATE, (next: GroupGameRoomStateDto) => {
      setRoomState((prev) => {
        if (prev && next.stateVersion < prev.stateVersion) {
          return prev;
        }
        const samePlayingStep = Boolean(
          prev &&
            prev.status === "PLAYING" &&
            next.status === "PLAYING" &&
            prev.currentStepOrder === next.currentStepOrder,
        );
        return {
          ...next,
          mySelectedOptionId:
            next.mySelectedOptionId ??
            (samePlayingStep ? prev!.mySelectedOptionId : null),
          mySessionId: next.mySessionId ?? prev?.mySessionId ?? null,
        };
      });
      if (next.lastResolution) {
        setLastResolution(next.lastResolution);
      }
    });

    socket.on(
      SOCKET_EVENTS.ROOM_VOTE_TALLY,
      (payload: {
        stateVersion: number;
        voteTally: GroupRoomVoteTallyDto[];
      }) => {
        setRoomState((prev) =>
          prev && payload.stateVersion >= prev.stateVersion
            ? {
                ...prev,
                stateVersion: payload.stateVersion,
                voteTally: payload.voteTally,
              }
            : prev,
        );
      },
    );

    socket.on(
      SOCKET_EVENTS.ROOM_STEP_RESOLVED,
      (res: GroupRoomStepResolutionDto) => {
        setLastResolution(res);
      },
    );

    socket.on(SOCKET_EVENTS.ERROR_EVENT, (err: { message?: string }) => {
      if (err.message) setNotice(err.message);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [state, accessToken, roomId]);

  const fallbackSyncedKeyRef = React.useRef<string | null>(null);
  const voteMap = new Map(
    roomState ? roomState.voteTally.map((t) => [t.optionId, t.voteCount]) : [],
  );
  const totalVotes = roomState
    ? roomState.voteTally.reduce((s, t) => s + t.voteCount, 0)
    : 0;
  const requiresVote = Boolean(roomState?.currentStep?.question);
  const waitingForFirstVoteAfterTimeout = Boolean(
    roomState?.status === "PLAYING" &&
      secondsLeft === 0 &&
      requiresVote &&
      totalVotes === 0,
  );

  // Fallback đồng bộ 1 lần khi hết 60s có phiếu (phòng trường hợp sự kiện Socket.IO bị lỡ)
  React.useEffect(() => {
    if (
      state !== "ready" ||
      !accessToken ||
      !roomState ||
      roomState.status !== "PLAYING" ||
      secondsLeft > 0 ||
      (requiresVote && totalVotes === 0)
    ) {
      return;
    }

    const syncKey = `${roomState.currentStepOrder}:${roomState.stateVersion}`;
    if (fallbackSyncedKeyRef.current === syncKey) {
      return;
    }

    const timer = setTimeout(() => {
      fallbackSyncedKeyRef.current = syncKey;
      void fetchGroupRoomState(accessToken, roomId).then((res) => {
        if (!res.ok) return;
        setRoomState((prev) => {
          if (prev && res.data.stateVersion < prev.stateVersion) {
            return prev;
          }
          return res.data;
        });
        if (res.data.lastResolution) {
          setLastResolution(res.data.lastResolution);
        }
      });
    }, 1200);

    return () => clearTimeout(timer);
  }, [state, accessToken, roomId, roomState, secondsLeft, requiresVote, totalVotes]);

  const isHost = Boolean(
    user && roomState && roomState.hostUserId === user.id,
  );

  const handleStart = async () => {
    if (!accessToken) return;
    setBusyAction("start");
    setNotice(null);
    const res = await startGroupRoom(accessToken, roomId);
    setBusyAction(null);
    if (!res.ok) {
      setNotice(res.message);
      return;
    }
    setRoomState(res.data);
  };

  const handleVote = async (optionId: string) => {
    if (!accessToken) return;
    setBusyAction(`vote-${optionId}`);
    setNotice(null);
    const res = await castGroupRoomVote(accessToken, roomId, {
      selectedOptionId: optionId,
    });
    setBusyAction(null);
    if (!res.ok) {
      setNotice(res.message);
      return;
    }
    setRoomState((prev) =>
      prev &&
      res.data.stateVersion >= prev.stateVersion &&
      prev.currentStep?.id === res.data.gameStepId
        ? {
            ...prev,
            stateVersion: res.data.stateVersion,
            voteTally: res.data.voteTally,
            mySelectedOptionId: res.data.mySelectedOptionId,
          }
        : prev,
    );
  };

  const handleResolveStep = async () => {
    if (!accessToken || !roomState) return;
    setBusyAction("resolve");
    setNotice(null);
    const res = await resolveGroupRoomStep(
      accessToken,
      roomId,
      roomState.currentStepOrder,
    );
    setBusyAction(null);
    if (!res.ok) {
      // Nếu đua với tự chốt của server (409 CONFLICT), đồng bộ lại state mới nhất thay vì báo lỗi giả
      if (res.status === 409) {
        const latest = await fetchGroupRoomState(accessToken, roomId);
        if (latest.ok) {
          setRoomState((prev) =>
            !prev || latest.data.stateVersion >= prev.stateVersion
              ? latest.data
              : prev,
          );
          if (latest.data.lastResolution) {
            setLastResolution(latest.data.lastResolution);
          }
        }
        return;
      }
      setNotice(res.message);
      return;
    }
    setLastResolution(res.data.resolution);
    setRoomState(res.data.roomState);
  };

  const handleLeave = async () => {
    if (!accessToken) return;
    await leaveGroupRoom(accessToken, roomId);
    window.location.href = `/groups/${groupId}`;
  };

  if (state === "loading") {
    return <LoadingState title="Đang kết nối phòng chơi nhóm trực tuyến..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để tham gia phòng chơi nhóm"
        description="Phòng chơi nhóm yêu cầu tài khoản thành viên của nhóm học tập."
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
        title="Bạn không có quyền truy cập phòng chơi này"
        description={errorMessage}
        action={
          <Link
            href="/groups"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Về danh sách nhóm
          </Link>
        }
      />
    );
  }

  if (state === "error" || !roomState) {
    return (
      <ErrorState
        title="Không thể tải phòng chơi nhóm"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="periwinkle">Phòng {roomState.roomCode}</Badge>
              <Badge
                variant={
                  roomState.status === "PLAYING"
                    ? "mint"
                    : roomState.status === "FINISHED"
                      ? "sun"
                      : "neutral"
                }
              >
                {roomState.status}
              </Badge>
              {roomState.status === "PLAYING" ? (
                <Badge variant="danger">
                  <ShieldAlert className="mr-1 h-3 w-3" aria-hidden="true" />
                  Trợ lý AI đang khóa
                </Badge>
              ) : null}
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[var(--text-ink)] sm:text-2xl">
              {roomState.gameLevelTitle}
            </h1>
            <p className="text-xs text-[var(--text-soft)]">
              Điểm đồng đội: <strong>{roomState.teamXp} XP</strong> · Bước{" "}
              {roomState.currentStepOrder}/{roomState.totalSteps} · Phiên bản
              đồng bộ v{roomState.stateVersion}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {roomState.status === "PLAYING" ? (
              <div className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--tint-butter)] px-3.5 text-sm font-extrabold text-[#9A6300]">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {secondsLeft}s
              </div>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleLeave()}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Rời phòng
            </Button>
          </div>
        </div>
      </div>

      {notice ? (
        <Alert variant="warning" title="Thông báo phòng chơi">
          {notice}
        </Alert>
      ) : null}

      {lastResolution ? (
        <Alert
          variant={lastResolution.isCorrect ? "success" : "warning"}
          title={`Kết quả bước ${lastResolution.stepOrder}: ${
            lastResolution.isCorrect
              ? `Chính xác (+${lastResolution.stepXpEarned} XP)`
              : "Chưa chính xác (0 XP)"
          }`}
        >
          <p>{lastResolution.explanationAfterAnswer}</p>
          <p className="mt-1 text-xs opacity-80">
            Cơ chế chốt: {lastResolution.decidedBy} (Đa số phiếu · hòa theo chủ
            phòng QD-17).
          </p>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {roomState.status === "WAITING" ? (
            <Card>
              <CardHeader>
                <CardTitle>Phòng chờ đồng đội</CardTitle>
                <CardDescription>
                  Khi chủ phòng bấm Bắt đầu, toàn bộ thành viên trong phòng sẽ
                  vào ván chơi đồng bộ và Trợ lý AI sẽ tạm khóa cho đến khi kết
                  thúc.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {isHost ? (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busyAction === "start"}
                    onClick={() => void handleStart()}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    {busyAction === "start"
                      ? "Đang bắt đầu..."
                      : "Bắt đầu ván chơi nhóm"}
                  </Button>
                ) : (
                  <p className="text-sm font-semibold text-[var(--text-soft)]">
                    Đang chờ chủ phòng <strong>{roomState.hostDisplayName}</strong>{" "}
                    bấm bắt đầu...
                  </p>
                )}
              </CardContent>
            </Card>
          ) : roomState.status === "PLAYING" && roomState.currentStep ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  Bước {roomState.currentStep.stepOrder}:{" "}
                  {roomState.currentStep.title}
                </CardTitle>
                <CardDescription>
                  {roomState.currentStep.instruction}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {(() => {
                  const visualKey =
                    lastResolution?.visualStateAfter ??
                    roomState.currentStep.sceneConfig.visualStateBefore;
                  return (
                    <Experiment2DCanvas
                      visualStateKey={visualKey}
                      state={resolveVisualState(visualKey)}
                      stepTitle={roomState.currentStep.title}
                    />
                  );
                })()}

                {roomState.currentStep.question ? (
                  <div className="space-y-3">
                    <p className="text-sm font-bold text-[var(--text-ink)]">
                      {roomState.currentStep.question.promptText}
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {roomState.currentStep.question.options.map((opt) => {
                        const count = voteMap.get(opt.id) ?? 0;
                        const pct =
                          totalVotes > 0
                            ? Math.round((count / totalVotes) * 100)
                            : 0;
                        const selected =
                          roomState.mySelectedOptionId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleVote(opt.id)}
                            className={`flex min-h-[56px] flex-col gap-2 rounded-2xl border p-3.5 text-left transition-colors ${
                              selected
                                ? "border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)]/50"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)]"
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[var(--text-ink)]">
                                {opt.label}
                              </span>
                              <Badge variant={selected ? "periwinkle" : "neutral"}>
                                {count} phiếu
                              </Badge>
                            </div>
                            <ProgressBar
                              value={pct}
                              tone={selected ? "periwinkle" : "mint"}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  <div className="space-y-1 text-xs text-[var(--text-soft)]">
                    <p>
                      Hòa phiếu sẽ ưu tiên lựa chọn của chủ phòng (
                      {roomState.hostDisplayName}).
                    </p>
                    {waitingForFirstVoteAfterTimeout ? (
                      <p className="font-semibold text-[#9A6300]">
                        Hết 60 giây nhưng chưa có phiếu nào — phòng đang giữ
                        trạng thái chờ (QD-17).
                      </p>
                    ) : null}
                  </div>
                  {isHost || secondsLeft === 0 ? (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={
                        busyAction === "resolve" ||
                        (requiresVote && totalVotes === 0)
                      }
                      onClick={() => void handleResolveStep()}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {busyAction === "resolve"
                        ? "Đang chốt bước..."
                        : "Chốt đáp án bước này"}
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>
                  {roomState.status === "FINISHED"
                    ? "Chúc mừng cả nhóm đã hoàn thành!"
                    : "Phòng chơi đã kết thúc"}
                </CardTitle>
                <CardDescription>
                  Tổng điểm đồng đội: <strong>{roomState.teamXp} XP</strong>.
                  Điểm thưởng cá nhân đã được cộng qua sổ cái XP và đồng bộ lên
                  Bảng xếp hạng Nhóm.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                <Link
                  href={`/groups/${groupId}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
                >
                  Quay lại nhóm học
                </Link>
                <Link
                  href="/leaderboard"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-2.5 text-sm font-bold text-[var(--text-ink)]"
                >
                  Xem bảng xếp hạng
                </Link>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4" aria-hidden="true" />
              Thành viên trong phòng ({roomState.participants.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {roomState.participants.map((p) => (
              <div
                key={p.userId}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Avatar displayName={p.displayName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[var(--text-ink)]">
                      {p.displayName}
                    </p>
                    <p className="text-[11px] text-[var(--text-soft)]">
                      {p.isOnline ? "Đang trực tuyến" : "Ngoại tuyến"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {p.isHost ? (
                    <Badge variant="sun">
                      <Crown className="mr-1 h-3 w-3" aria-hidden="true" />
                      Chủ phòng
                    </Badge>
                  ) : null}
                  {roomState.status === "PLAYING" && p.hasVotedCurrentStep ? (
                    <Badge variant="mint">Đã chọn</Badge>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

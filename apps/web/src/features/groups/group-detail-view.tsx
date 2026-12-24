"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Flag,
  Gamepad2,
  Lock,
  MessageSquare,
  Pin,
  Play,
  Send,
  Trophy,
  Unlock,
  Users,
} from "lucide-react";
import {
  SOCKET_EVENTS,
  type CurrentUserDto,
  type GameLevelListItemDto,
  type StudyGroupDetailDto,
  type GroupGameRoomSummaryDto,
  type GroupLeaderboardResponseDto,
  type GroupMessageDto,
  type GroupSharedItemDto,
} from "@learnchemix/api-contracts";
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
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  Select,
  Tabs,
} from "@learnchemix/ui";
import { io as createSocketClient, type Socket } from "socket.io-client";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import { fetchGameLevels } from "@/lib/api-client/games";
import {
  createGroupRoom,
  fetchGroupLeaderboard,
  fetchGroupMessages,
  fetchGroupRooms,
  fetchGroupSharedItems,
  sendGroupMessageHttp,
  updateGroupChatLock,
} from "@/lib/api-client/groups-realtime";
import { fetchGroupDetail } from "@/lib/api-client/groups-teachers";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function getRealtimeOrigin(): string {
  const apiUrl =
    process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api";
  return apiUrl.replace(/\/api\/?$/, "");
}

export interface GroupDetailViewProps {
  groupId: string;
}

export function GroupDetailView({ groupId }: GroupDetailViewProps) {
  const router = useRouter();
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<CurrentUserDto | null>(null);
  const [detail, setDetail] = React.useState<StudyGroupDetailDto | null>(null);
  const [sharedItems, setSharedItems] = React.useState<GroupSharedItemDto[]>([]);
  const [rooms, setRooms] = React.useState<GroupGameRoomSummaryDto[]>([]);
  const [messages, setMessages] = React.useState<GroupMessageDto[]>([]);
  const [leaderboard, setLeaderboard] =
    React.useState<GroupLeaderboardResponseDto | null>(null);
  const [gameLevels, setGameLevels] = React.useState<GameLevelListItemDto[]>([]);

  const [activeTab, setActiveTab] = React.useState("chat");
  const [selectedLevelId, setSelectedLevelId] = React.useState("");
  const [chatInput, setChatInput] = React.useState("");
  const [chatNotice, setChatNotice] = React.useState<string | null>(null);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [socketConnected, setSocketConnected] = React.useState(false);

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
    const [meRes, detailRes] = await Promise.all([
      fetchCurrentUser(token),
      fetchGroupDetail(token, groupId),
    ]);

    if (meRes.ok) setUser(meRes.data);
    if (!detailRes.ok) {
      if (detailRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (detailRes.status === 403) {
        setErrorMessage(detailRes.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(detailRes.message);
      setState("error");
      return;
    }

    setDetail(detailRes.data);

    const [itemsRes, roomsRes, msgRes, lbRes, levelsRes] = await Promise.all([
      fetchGroupSharedItems(token, groupId),
      fetchGroupRooms(token, groupId),
      fetchGroupMessages(token, groupId),
      fetchGroupLeaderboard(token, groupId),
      fetchGameLevels(token, { page: 1, limit: 20 }),
    ]);

    if (itemsRes.ok) setSharedItems(itemsRes.data);
    if (roomsRes.ok) setRooms(roomsRes.data);
    if (msgRes.ok) setMessages(msgRes.data);
    if (lbRes.ok) setLeaderboard(lbRes.data);
    if (levelsRes.ok) {
      setGameLevels(levelsRes.data);
      if (levelsRes.data[0] && !selectedLevelId) {
        setSelectedLevelId(levelsRes.data[0].id);
      }
    }

    setState("ready");
  }, [groupId, selectedLevelId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Kết nối Socket.IO cho chat nhóm realtime (W29)
  React.useEffect(() => {
    if (state !== "ready" || !accessToken) return;
    const socket = createSocketClient(`${getRealtimeOrigin()}/realtime`, {
      auth: { token: accessToken },
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setSocketConnected(true);
      socket.emit(SOCKET_EVENTS.GROUP_JOIN, { groupId });
    });
    socket.on("disconnect", () => setSocketConnected(false));
    socket.on(SOCKET_EVENTS.CHAT_MESSAGE, (msg: GroupMessageDto) => {
      if (msg.groupId === groupId && !msg.roomId) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
      }
    });
    socket.on(
      SOCKET_EVENTS.CHAT_MESSAGE_HIDDEN,
      (payload: { messageId: string }) => {
        setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
      },
    );
    socket.on(SOCKET_EVENTS.ERROR_EVENT, (err: { message?: string }) => {
      if (err.message) setChatNotice(err.message);
    });

    return () => {
      socket.emit(SOCKET_EVENTS.GROUP_LEAVE, { groupId });
      socket.disconnect();
      socketRef.current = null;
    };
  }, [state, accessToken, groupId]);

  const isManager = Boolean(
    detail &&
      user &&
      (detail.ownerId === user.id ||
        detail.myRole === "OWNER" ||
        detail.myRole === "MODERATOR"),
  );

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !chatInput.trim()) return;
    setChatNotice(null);
    const content = chatInput.trim();
    setChatInput("");

    if (socketRef.current?.connected) {
      socketRef.current.emit(SOCKET_EVENTS.CHAT_SEND, {
        groupId,
        content,
      });
      return;
    }

    const res = await sendGroupMessageHttp(accessToken, groupId, { content });
    if (!res.ok) {
      setChatNotice(res.message);
      setChatInput(content);
      return;
    }
    setMessages((prev) =>
      prev.some((m) => m.id === res.data.id) ? prev : [...prev, res.data],
    );
  };

  const handleToggleChatLock = async () => {
    if (!accessToken || !detail) return;
    setBusyAction("chat-lock");
    const res = await updateGroupChatLock(
      accessToken,
      groupId,
      !detail.isChatLocked,
    );
    setBusyAction(null);
    if (res.ok) {
      setDetail({ ...detail, isChatLocked: res.data.isChatLocked });
    }
  };

  const handleCreateRoom = async () => {
    if (!accessToken || !selectedLevelId) return;
    setBusyAction("create-room");
    const res = await createGroupRoom(accessToken, groupId, {
      gameLevelId: selectedLevelId,
    });
    setBusyAction(null);
    if (!res.ok) {
      setChatNotice(res.message);
      return;
    }
    router.push(`/groups/${groupId}/rooms/${res.data.id}`);
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải không gian nhóm học tập..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để vào nhóm học tập"
        description="Nhóm học luôn mặc định riêng tư; chỉ thành viên của nhóm mới xem được bài ghim, phòng chơi nhóm và thảo luận."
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
        title="Bạn chưa phải thành viên của nhóm này"
        description={errorMessage}
        action={
          <Link
            href="/groups/join"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Nhập mã mời tham gia nhóm
          </Link>
        }
      />
    );
  }

  if (state === "error" || !detail) {
    return (
      <ErrorState
        title="Không thể tải chi tiết nhóm học"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="periwinkle">{detail.codeBadge}</Badge>
              <Badge variant="neutral">{detail.gradeName}</Badge>
              <Badge variant={socketConnected ? "mint" : "neutral"}>
                {socketConnected ? "Trực tuyến" : "Đang đồng bộ"}
              </Badge>
              {detail.isChatLocked ? (
                <Badge variant="sun">Chat đang tạm khóa</Badge>
              ) : null}
            </div>
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)] sm:text-3xl">
              {detail.name}
            </h1>
            <p className="text-sm text-[var(--text-soft)]">
              Chủ nhóm: <strong>{detail.ownerDisplayName}</strong> ·{" "}
              {detail.activeMembersCount} thành viên đang hoạt động · Mã mời:{" "}
              <code className="rounded bg-[var(--bg-canvas)] px-2 py-0.5 font-mono font-bold text-[var(--brand-periwinkle)]">
                {detail.inviteCode}
              </code>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {isManager ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busyAction === "chat-lock"}
                onClick={() => void handleToggleChatLock()}
              >
                {detail.isChatLocked ? (
                  <>
                    <Unlock className="h-4 w-4" aria-hidden="true" />
                    Mở khóa chat
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    Tạm khóa chat
                  </>
                )}
              </Button>
            ) : null}
            <Link
              href="/groups"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-bold text-[var(--text-ink)]"
            >
              ← Danh sách nhóm
            </Link>
          </div>
        </div>
      </div>

      {chatNotice ? (
        <Alert variant="warning" title="Thông báo nhóm">
          {chatNotice}
        </Alert>
      ) : null}

      <Tabs
        activeTabId={activeTab}
        onTabChange={setActiveTab}
        items={[
          {
            id: "chat",
            label: "Thảo luận nhóm",
            content: (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    Chat nhóm an toàn (chỉ văn bản, tự lọc ngôn từ)
                  </CardTitle>
                  <CardDescription>
                    Không gửi ảnh/tệp đính kèm. Mọi tin nhắn vi phạm có thể báo
                    cáo trực tiếp cho đội kiểm duyệt.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                    {messages.length === 0 ? (
                      <p className="py-8 text-center text-sm text-[var(--text-soft)]">
                        Chưa có tin nhắn nào. Hãy gửi lời chào hoặc đặt câu hỏi
                        Hóa học cho nhóm nhé!
                      </p>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <Avatar displayName={m.senderDisplayName} size="sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-extrabold text-[var(--text-ink)]">
                                  {m.senderDisplayName}
                                </span>
                                <span className="text-[11px] text-[var(--text-soft)]">
                                  {new Date(m.createdAt).toLocaleTimeString(
                                    "vi-VN",
                                    { hour: "2-digit", minute: "2-digit" },
                                  )}
                                </span>
                              </div>
                              <p className="mt-1 break-words text-sm text-[var(--text-ink)]">
                                {m.content}
                              </p>
                            </div>
                          </div>
                          {user && m.senderId !== user.id ? (
                            <Link
                              href={`/help?reportType=GROUP_MESSAGE&targetId=${m.id}`}
                              title="Báo cáo tin nhắn vi phạm"
                              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--text-soft)] hover:bg-[var(--tint-danger)] hover:text-[var(--state-danger)]"
                            >
                              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                              Báo cáo
                            </Link>
                          ) : null}
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendChat} className="flex gap-2">
                    <Input
                      aria-label="Nhập tin nhắn thảo luận nhóm"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      maxLength={500}
                      disabled={detail.isChatLocked && !isManager}
                      placeholder={
                        detail.isChatLocked && !isManager
                          ? "Chat đang tạm khóa bởi giáo viên / chủ nhóm..."
                          : "Nhập tin nhắn thảo luận Hóa học (tối đa 500 ký tự)..."
                      }
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={
                        (detail.isChatLocked && !isManager) || !chatInput.trim()
                      }
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      Gửi
                    </Button>
                  </form>
                </CardContent>
              </Card>
            ),
          },
          {
            id: "rooms",
            label: `Phòng chơi nhóm (${rooms.length})`,
            content: (
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                      Tạo phòng chơi mô phỏng đồng đội (W13)
                    </CardTitle>
                    <CardDescription>
                      Cả nhóm cùng quan sát thí nghiệm 2D và bình chọn đáp án
                      theo đa số (60s/bước). Trợ lý AI tự khóa trong lúc chơi.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-3">
                    <div className="min-w-[240px] flex-1">
                      <Select
                        aria-label="Chọn màn chơi mô phỏng"
                        value={selectedLevelId}
                        onChange={(e) => setSelectedLevelId(e.target.value)}
                      >
                        {gameLevels.map((lvl) => (
                          <option key={lvl.id} value={lvl.id}>
                            {lvl.title} ({lvl.grade.name})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busyAction === "create-room" || !selectedLevelId}
                      onClick={() => void handleCreateRoom()}
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      {busyAction === "create-room"
                        ? "Đang tạo phòng..."
                        : "Tạo phòng chơi mới"}
                    </Button>
                  </CardContent>
                </Card>

                {rooms.length === 0 ? (
                  <EmptyState
                    title="Chưa có phòng chơi nhóm nào"
                    description="Hãy chọn một màn thí nghiệm ở trên và mở phòng chơi cùng các bạn trong nhóm!"
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {rooms.map((room) => (
                      <Card key={room.id}>
                        <CardHeader>
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant={
                                room.status === "PLAYING"
                                  ? "mint"
                                  : room.status === "WAITING"
                                    ? "sun"
                                    : "neutral"
                              }
                            >
                              {room.status === "WAITING"
                                ? "Đang chờ"
                                : room.status === "PLAYING"
                                  ? "Đang chơi"
                                  : "Đã kết thúc"}
                            </Badge>
                            <span className="font-mono text-xs font-bold text-[var(--text-soft)]">
                              {room.roomCode}
                            </span>
                          </div>
                          <CardTitle className="mt-1 text-base">
                            {room.gameLevelTitle}
                          </CardTitle>
                          <CardDescription>
                            Chủ phòng: {room.hostDisplayName} ·{" "}
                            {room.participantCount} thành viên · {room.teamXp} XP
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <Link
                            href={`/groups/${groupId}/rooms/${room.id}`}
                            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
                          >
                            {room.status === "FINISHED"
                              ? "Xem kết quả phòng"
                              : "Vào phòng chơi ngay →"}
                          </Link>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            ),
          },
          {
            id: "leaderboard",
            label: "BXH Nhóm",
            content: (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Trophy className="h-4 w-4 text-[#9A6300]" aria-hidden="true" />
                    Bảng xếp hạng nội bộ nhóm
                  </CardTitle>
                  <CardDescription>
                    Tính theo điểm XP các thành viên tích lũy từ hoạt động phòng
                    chơi nhóm (`lb:group`).
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!leaderboard || leaderboard.entries.length === 0 ? (
                    <EmptyState
                      title="Chưa có điểm XP nhóm"
                      description="Hãy hoàn thành ván chơi đầu tiên trong phòng chơi nhóm để ghi danh lên bảng xếp hạng nhóm!"
                    />
                  ) : (
                    <div className="space-y-2">
                      {leaderboard.entries.map((entry) => (
                        <div
                          key={entry.userId}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-7 text-center text-sm font-extrabold text-[var(--brand-periwinkle)]">
                              #{entry.rank}
                            </span>
                            <Avatar displayName={entry.displayName} size="sm" />
                            <span className="text-sm font-bold text-[var(--text-ink)]">
                              {entry.displayName}
                            </span>
                          </div>
                          <Badge variant="sun">{entry.xp} XP</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ),
          },
          {
            id: "shared",
            label: `Học liệu ghim (${sharedItems.length})`,
            content: (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Pin className="h-4 w-4" aria-hidden="true" />
                    Bài học &amp; Thử thách tuần của nhóm
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {sharedItems.length === 0 ? (
                    <EmptyState
                      title="Chưa có học liệu ghim"
                      description="Chủ nhóm hoặc giáo viên có thể ghim bài học chung và thử thách tuần cho cả nhóm."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {sharedItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3.5"
                        >
                          <div>
                            <Badge variant="periwinkle">{item.itemType}</Badge>
                            <p className="mt-1 text-sm font-bold text-[var(--text-ink)]">
                              {item.title}
                            </p>
                            <p className="text-xs text-[var(--text-soft)]">
                              Ghim bởi {item.creatorDisplayName}
                            </p>
                          </div>
                          {item.deadlineAt ? (
                            <span className="text-xs font-semibold text-[var(--text-soft)]">
                              Hạn:{" "}
                              {new Date(item.deadlineAt).toLocaleDateString("vi-VN")}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ),
          },
          {
            id: "members",
            label: `Thành viên (${detail.members.length})`,
            content: (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    Danh sách thành viên nhóm
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {detail.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] px-4 py-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <Avatar displayName={m.displayName} size="sm" />
                        <div>
                          <p className="text-sm font-bold text-[var(--text-ink)]">
                            {m.displayName}
                          </p>
                          <p className="text-xs text-[var(--text-soft)]">
                            {m.memberRole} · {m.groupXp} XP nhóm
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant={
                          m.membershipStatus === "ACTIVE" ? "mint" : "sun"
                        }
                      >
                        {m.membershipStatus}
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}

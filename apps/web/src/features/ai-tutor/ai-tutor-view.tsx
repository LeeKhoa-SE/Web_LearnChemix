"use client";

import * as React from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  Bot,
  History,
  MessageSquarePlus,
  Play,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type {
  AiConversationSummaryDto,
  AiMessageDto,
  AiTutorStatusDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Drawer,
  ErrorState,
  ForbiddenState,
  LoadingState,
  LockedState,
  ProgressBar,
  Textarea,
} from "@learnchemix/ui";
import {
  deleteAiConversation,
  fetchAiConversationMessages,
  fetchAiConversations,
  fetchAiTutorStatus,
  sendAiChatMessage,
} from "@/lib/api-client/ai-tutor";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

const SUGGESTED_PROMPTS = [
  "Giải thích định luật bảo toàn khối lượng và thể tích mol khí ở 25 °C, 1 bar",
  "Khi thả viên zinc vào dung dịch hydrochloric acid loãng có hiện tượng gì?",
  "Nhỏ dung dịch sodium hydroxide vào dung dịch copper(II) sulfate tạo kết tủa màu gì?",
] as const;

/**
 * W08 — Trợ lý Hóa học AI:
 * - Khóa tự động (LockedState) khi đang có phiên game IN_PROGRESS (QD-06, QD-07).
 * - Hiển thị nguồn trích dẫn từ knowledge_chunks đã duyệt, hạn mức ngày, hỗ trợ Tổng đài 111.
 * - Render Markdown an toàn qua react-markdown (không dangerouslySetInnerHTML), 0 quảng cáo.
 */
export function AiTutorView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<AiTutorStatusDto | null>(null);
  const [conversations, setConversations] = React.useState<
    AiConversationSummaryDto[]
  >([]);
  const [activeConvId, setActiveConvId] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<AiMessageDto[]>([]);

  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [chatError, setChatError] = React.useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = React.useState(false);

  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");

  const loadInitial = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setViewState("unauthenticated");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setViewState("unauthenticated");
      return;
    }

    setAccessToken(token);
    const [statusRes, convRes] = await Promise.all([
      fetchAiTutorStatus(token),
      fetchAiConversations(token, { page: 1, limit: 20 }),
    ]);

    if (!statusRes.ok) {
      if (statusRes.status === 401) {
        setViewState("unauthenticated");
        return;
      }
      setErrorMessage(statusRes.message);
      setViewState("error");
      return;
    }

    setStatus(statusRes.data);
    if (convRes.ok) {
      setConversations(convRes.data);
    }
    setViewState("ready");
  }, []);

  React.useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const handleSelectConversation = async (convId: string) => {
    if (!accessToken) return;
    setActiveConvId(convId);
    setChatError(null);
    setMobileHistoryOpen(false);
    const res = await fetchAiConversationMessages(accessToken, convId);
    if (res.ok) {
      setMessages(res.data.messages);
    } else {
      setChatError(res.message);
    }
  };

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setChatError(null);
    setMobileHistoryOpen(false);
  };

  const handleDeleteConversation = async (convId: string) => {
    if (!accessToken) return;
    const res = await deleteAiConversation(accessToken, convId);
    if (!res.ok) {
      setChatError(res.message);
      return;
    }
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? draft).trim();
    if (!accessToken || !text || sending) return;

    setSending(true);
    setChatError(null);

    const res = await sendAiChatMessage(accessToken, {
      ...(activeConvId ? { conversationId: activeConvId } : {}),
      message: text,
    });

    setSending(false);

    if (!res.ok) {
      setChatError(res.message);
      // Nếu vừa bị ActiveGameGuard khóa hoặc hết quota -> làm mới trạng thái ngay
      if (res.status === 403 || res.status === 429) {
        const refreshed = await fetchAiTutorStatus(accessToken);
        if (refreshed.ok) {
          setStatus(refreshed.data);
        }
      }
      return;
    }

    setDraft("");
    setActiveConvId(res.data.conversation.id);
    setMessages((prev) => [
      ...prev,
      res.data.userMessage,
      res.data.assistantMessage,
    ]);
    setStatus((prev) => (prev ? { ...prev, quota: res.data.quota } : prev));
    setConversations((prev) => {
      const rest = prev.filter((c) => c.id !== res.data.conversation.id);
      return [res.data.conversation, ...rest];
    });
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang khởi tạo Trợ lý Hóa học AI..." />;
  }

  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để trò chuyện với Trợ lý Hóa học AI"
        description="Giải đáp kiến thức Hóa học Lớp 8–12 theo chương trình GDPT 2018 có trích nguồn từ học liệu đã kiểm duyệt và bộ lọc an toàn cho học sinh."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/login"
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

  if (viewState === "error" || !status) {
    return (
      <ErrorState
        title="Không thể mở Trợ lý Hóa học AI"
        description={errorMessage}
        onRetry={() => void loadInitial()}
      />
    );
  }

  const quotaPct =
    status.quota.dailyLimit > 0
      ? Math.min(
          100,
          Math.round((status.quota.requestCount / status.quota.dailyLimit) * 100),
        )
      : 100;
  const quotaExhausted = status.quota.remainingRequests <= 0;

  const sidebarContent = (
    <div className="space-y-4">
      <Button
        type="button"
        variant="primary"
        className="w-full"
        onClick={handleNewConversation}
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        Cuộc trò chuyện mới
      </Button>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <ProgressBar
          value={quotaPct}
          label={`Hạn mức hôm nay (${status.quota.requestCount}/${status.quota.dailyLimit} lượt)`}
          showValue
          tone={quotaExhausted ? "coral" : "periwinkle"}
        />
        <p className="mt-1.5 text-xs text-[var(--text-soft)]">
          Còn lại <strong>{status.quota.remainingRequests}</strong> lượt hỏi trong
          ngày {status.quota.usageDate}.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-soft)]">
          Lịch sử trò chuyện ({conversations.length})
        </p>
        {conversations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-soft)]">
            Chưa có cuộc trò chuyện nào. Hãy đặt câu hỏi Hóa học đầu tiên của bạn!
          </p>
        ) : (
          <ul className="space-y-1.5">
            {conversations.map((c) => {
              const active = c.id === activeConvId;
              return (
                <li
                  key={c.id}
                  className={
                    active
                      ? "flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3 py-2"
                      : "flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 hover:bg-[var(--bg-canvas)]"
                  }
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectConversation(c.id)}
                    className="min-h-[44px] min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <span className="block truncate text-xs font-bold text-[var(--text-ink)]">
                      {c.title}
                    </span>
                    <span className="text-[11px] text-[var(--text-soft)]">
                      {c.messageCount} tin nhắn
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa cuộc trò chuyện ${c.title}`}
                    onClick={() => void handleDeleteConversation(c.id)}
                    className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-soft)] hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-semibold text-[var(--text-soft)]">
          <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
            Trang chủ
          </Link>{" "}
          / <span className="font-bold text-[var(--text-ink)]">Trợ lý Hóa học AI</span>
        </p>

        <Button
          type="button"
          variant="secondary"
          className="lg:hidden"
          onClick={() => setMobileHistoryOpen(true)}
        >
          <History className="h-4 w-4" aria-hidden="true" />
          Lịch sử ({conversations.length})
        </Button>
      </div>

      <Drawer
        open={mobileHistoryOpen}
        onClose={() => setMobileHistoryOpen(false)}
        title="Lịch sử & Hạn mức Trợ lý AI"
      >
        {sidebarContent}
      </Drawer>

      {/* Trạng thái bị khóa tuyệt đối khi đang chơi game hoặc làm bài Quiz (ActiveGameGuard — QD-06, QD-07) */}
      {status.lockedByActiveQuiz && status.activeQuizAttempt ? (
        <LockedState
          title="Trợ lý Hóa học AI đang tạm khóa khi làm bài Quiz"
          description={`Bạn đang có lượt làm bài Quiz "${status.activeQuizAttempt.quizTitle}" (${status.activeQuizAttempt.totalQuestions} câu) chưa nộp. Theo quy tắc công bằng hệ thống (QD-06, QD-07), Trợ lý AI sẽ tự động mở khóa ngay sau khi bạn nộp bài hoặc kết thúc lượt làm bài.`}
          action={
            <Link
              href={`/quizzes/${status.activeQuizAttempt.quizId}/play`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Quay lại bài Quiz đang làm
            </Link>
          }
        />
      ) : status.lockedByActiveGame && status.activeGameSession ? (
        <LockedState
          title="Trợ lý Hóa học AI đang tạm khóa khi chơi"
          description={`Bạn đang có phiên chơi "${status.activeGameSession.levelTitle}" chưa kết thúc (Bước ${status.activeGameSession.currentStepOrder}/${status.activeGameSession.totalSteps}). Theo quy tắc công bằng hệ thống (QD-07), Trợ lý AI sẽ tự động mở khóa ngay sau khi bạn hoàn thành hoặc bỏ dở phiên chơi.`}
          action={
            <Link
              href={`/games/${status.activeGameSession.gameLevelId}/play`}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Quay lại phiên chơi ngay
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Cột trái desktop chuẩn Figma W08 */}
          <div className="hidden lg:col-span-3 lg:block">
            <Card>
              <CardContent className="pt-5">{sidebarContent}</CardContent>
            </Card>
          </div>

          {/* Cột giữa: Khung trò chuyện */}
          <div className="lg:col-span-6">
            <Card className="flex min-h-[540px] flex-col justify-between">
              <CardHeader className="flex flex-col gap-2 border-b border-[var(--border-subtle)] pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 font-[family-name:var(--font-heading)] text-xl text-[var(--brand-periwinkle)]">
                    <Bot className="h-5 w-5" aria-hidden="true" />
                    Trợ lý Hóa học AI
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Giải thích từng bước dựa trên tài liệu Hóa học đã được kiểm
                    duyệt (RAG).
                  </CardDescription>
                </div>
                <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-[var(--tint-mint)] px-3 py-1 text-[11px] font-extrabold text-[#146C56]">
                  <span
                    className="h-2 w-2 rounded-full bg-[var(--state-leaf)]"
                    aria-hidden="true"
                  />
                  Ngoài chế độ chơi · Đang sẵn sàng
                </span>
              </CardHeader>

              <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-4">
                <div className="space-y-4">
                  {messages.length === 0 ? (
                    <div className="space-y-4 py-4">
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-sm text-[var(--text-ink)]">
                        <p className="font-bold">
                          Xin chào! Mình là Trợ lý Hóa học LearnChemix.
                        </p>
                        <p className="mt-1 text-xs text-[var(--text-soft)]">
                          Bạn có thể hỏi về lý thuyết, cách cân bằng phương trình,
                          hiện tượng thí nghiệm 2D hoặc bài tập tính theo mol (24,79
                          L/mol ở 25 °C, 1 bar).
                        </p>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-soft)]">
                          Gợi ý câu hỏi nhanh
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          {SUGGESTED_PROMPTS.map((sample) => (
                            <button
                              key={sample}
                              type="button"
                              disabled={sending || quotaExhausted}
                              onClick={() => void handleSend(sample)}
                              className="min-h-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text-ink)] hover:border-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]/40 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {sample}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {messages.map((msg) => {
                        const isUser = msg.senderRole === "USER";
                        const isSelfHarmSupport =
                          !isUser && msg.blockReason === "SELF_HARM_SUPPORT";

                        return (
                          <div
                            key={msg.id}
                            className={
                              isUser ? "flex justify-end" : "flex justify-start"
                            }
                          >
                            <div
                              className={
                                isUser
                                  ? "max-w-[85%] rounded-2xl bg-[var(--brand-periwinkle)] px-4 py-3 text-sm text-white"
                                  : isSelfHarmSupport
                                    ? "w-full rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3.5 text-sm text-[var(--text-ink)]"
                                    : "max-w-[92%] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-ink)]"
                              }
                            >
                              {isSelfHarmSupport ? (
                                <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-amber-800">
                                  Hỗ trợ an toàn học sinh · Tổng đài Quốc gia 111
                                </p>
                              ) : null}

                              <div className="prose prose-sm max-w-none break-words leading-relaxed">
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                  {msg.content}
                                </ReactMarkdown>
                              </div>

                              {!isUser && msg.citations.length > 0 ? (
                                <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
                                  <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-soft)]">
                                    Nguồn học liệu đã kiểm duyệt:
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {msg.citations.map((cit, idx) =>
                                      cit.href ? (
                                        <Link
                                          key={cit.chunkId}
                                          href={cit.href}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]"
                                        >
                                          <BookOpen
                                            className="h-3 w-3"
                                            aria-hidden="true"
                                          />
                                          [{idx + 1}] {cit.title}
                                        </Link>
                                      ) : (
                                        <span
                                          key={cit.chunkId}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-soft)]"
                                        >
                                          [{idx + 1}] {cit.title}
                                        </span>
                                      ),
                                    )}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {chatError ? (
                  <Alert variant="danger" title="Không thể gửi câu hỏi">
                    {chatError}
                  </Alert>
                ) : null}

                {quotaExhausted ? (
                  <Alert variant="warning" title="Đã dùng hết hạn mức hỏi AI hôm nay">
                    Bạn đã sử dụng đủ {status.quota.dailyLimit} lượt hỏi AI hôm
                    nay. Hạn mức sẽ tự làm mới vào 00:00 ngày mai.
                  </Alert>
                ) : null}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="space-y-2 border-t border-[var(--border-subtle)] pt-3"
                >
                  <Textarea
                    aria-label="Nhập câu hỏi Hóa học của bạn"
                    rows={3}
                    placeholder="Nhập câu hỏi Hóa học Lớp 8–12 (VD: Cân bằng phương trình Fe + HCl -> FeCl2 + H2)..."
                    value={draft}
                    disabled={sending || quotaExhausted}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[var(--text-soft)]">
                      Còn {status.quota.remainingRequests}/
                      {status.quota.dailyLimit} lượt hôm nay
                    </span>
                    <Button
                      type="submit"
                      variant="coral"
                      disabled={
                        sending || quotaExhausted || draft.trim().length < 2
                      }
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {sending ? "Trợ lý đang suy nghĩ..." : "Gửi câu hỏi →"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Cột phải chuẩn Figma W08: Gợi ý hỏi nhanh + Quy tắc sử dụng AI nền vàng bơ */}
          <div className="space-y-4 lg:col-span-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-soft)]">
                  Gợi ý hỏi nhanh
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {SUGGESTED_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={sending || quotaExhausted}
                    onClick={() => void handleSend(sample)}
                    className="min-h-[44px] w-full cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-left text-xs font-semibold text-[var(--text-ink)] transition-colors hover:border-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]/40 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {sample}
                  </button>
                ))}
              </CardContent>
            </Card>

            <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--tint-butter)] p-4 text-xs leading-relaxed text-[var(--text-ink)]">
              <p className="flex items-center gap-1.5 font-extrabold uppercase tracking-wide">
                <ShieldCheck className="h-4 w-4 text-[#9A6300]" aria-hidden="true" />
                Quy tắc sử dụng AI
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[var(--text-ink)]/90">
                <li>
                  Tự động khóa trong phiên chơi trò chơi hoặc làm bài Quiz để
                  giữ công bằng.
                </li>
                <li>
                  Không nhập email, mật khẩu hay thông tin cá nhân vào câu hỏi.
                </li>
                <li>
                  Luôn đối chiếu với sách giáo khoa GDPT 2018 và thầy cô.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { Flag, LifeBuoy, Send, ShieldAlert } from "lucide-react";
import type {
  ContentReportItemDto,
  CurrentUserDto,
  SupportTicketDetailDto,
  SupportTicketSummaryDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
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
  FormField,
  Input,
  LoadingState,
  Select,
  Tabs,
  Textarea,
} from "@learnchemix/ui";
import { AdminShell } from "@/components/layout";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import {
  fetchAdminReports,
  fetchAdminTicketDetail,
  fetchAdminTickets,
  handleAdminReport,
  replyAdminTicket,
  updateAdminTicket,
} from "@/lib/api-client/support-moderation";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function AdminReportsView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [reports, setReports] = React.useState<ContentReportItemDto[]>([]);
  const [tickets, setTickets] = React.useState<SupportTicketSummaryDto[]>([]);
  const [selectedTicket, setSelectedTicket] =
    React.useState<SupportTicketDetailDto | null>(null);

  const [activeTab, setActiveTab] = React.useState("reports");
  const [resolutionNotes, setResolutionNotes] = React.useState<
    Record<string, string>
  >({});
  const [selectedActions, setSelectedActions] = React.useState<
    Record<
      string,
      "NONE" | "HIDE_MESSAGE" | "REMOVE_GROUP_MEMBER" | "LOCK_GROUP" | "SUSPEND_USER"
    >
  >({});
  const [replyBody, setReplyBody] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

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

    setAccessToken(token);
    const meRes = await fetchCurrentUser(token);
    if (!meRes.ok) {
      setState(meRes.status === 401 ? "unauthenticated" : "error");
      setErrorMessage(meRes.message);
      return;
    }
    setCurrentUser(meRes.data);

    const [repRes, tickRes] = await Promise.all([
      fetchAdminReports(token, { page: 1, limit: 30 }),
      fetchAdminTickets(token, { page: 1, limit: 30 }),
    ]);

    if (!repRes.ok) {
      if (repRes.status === 403) {
        setErrorMessage(repRes.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(repRes.message);
      setState("error");
      return;
    }

    setReports(repRes.data);
    if (tickRes.ok) setTickets(tickRes.data);
    setState("ready");
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const isSuperAdmin = Boolean(currentUser?.roles.includes("SUPER_ADMIN"));

  const handleResolveReport = async (
    reportId: string,
    status: "ACTION_TAKEN" | "DISMISSED",
  ) => {
    if (!accessToken) return;
    const note = (resolutionNotes[reportId] ?? "").trim();
    if (note.length < 5) {
      setNotice({
        variant: "danger",
        text: "Bắt buộc nhập lý do xử lý tối thiểu 5 ký tự (ghi audit log).",
      });
      return;
    }

    setBusyId(reportId);
    setNotice(null);
    const res = await handleAdminReport(accessToken, reportId, {
      status,
      resolutionNote: note,
      action:
        status === "DISMISSED" ? "NONE" : (selectedActions[reportId] ?? "NONE"),
    });
    setBusyId(null);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: "Đã cập nhật báo cáo vi phạm và ghi nhật ký kiểm toán.",
    });
    await load();
  };

  const openTicket = async (ticketId: string) => {
    if (!accessToken) return;
    const res = await fetchAdminTicketDetail(accessToken, ticketId);
    if (res.ok) setSelectedTicket(res.data);
  };

  const handleReplyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedTicket || !replyBody.trim()) return;
    setBusyId(selectedTicket.id);
    const res = await replyAdminTicket(accessToken, selectedTicket.id, {
      body: replyBody.trim(),
    });
    setBusyId(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setReplyBody("");
    await openTicket(selectedTicket.id);
  };

  const handleUpdateTicketStatus = async (
    ticketId: string,
    status: "IN_PROGRESS" | "RESOLVED" | "CLOSED",
  ) => {
    if (!accessToken) return;
    setBusyId(ticketId);
    const res = await updateAdminTicket(accessToken, ticketId, {
      status,
      assignToMe: true,
      reason: `Chuyển trạng thái sang ${status}`,
    });
    setBusyId(null);
    if (res.ok) {
      setSelectedTicket(res.data);
      await load();
    }
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải trung tâm Hỗ trợ & Kiểm duyệt..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập tài khoản Quản trị (2FA) để truy cập"
        description="Trang Hỗ trợ & Kiểm duyệt chỉ dành cho SUPER_ADMIN và SUPPORT_AGENT đã xác thực 2FA."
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
        title="Yêu cầu quyền Hỗ trợ / Quản trị & Xác thực 2FA (AAL2)"
        description={errorMessage}
        action={
          <Link
            href="/account"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Kiểm tra 2FA tại Tài khoản
          </Link>
        }
      />
    );
  }

  if (state === "error" || !currentUser) {
    return (
      <ErrorState
        title="Không thể tải dữ liệu kiểm duyệt"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const adminRole = currentUser.roles.includes("SUPER_ADMIN")
    ? "SUPER_ADMIN"
    : "SUPPORT_AGENT";

  return (
    <AdminShell
      activeId="reports"
      role={adminRole}
      displayName={currentUser.displayName}
      twoFactorEnabled={currentUser.mfaVerified}
      title="Hỗ trợ & Kiểm duyệt An toàn Học sinh (W16)"
    >
      <div className="space-y-5">
        <div>
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[28px]">
            Hỗ trợ người dùng &amp; Kiểm duyệt báo cáo
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-soft)]">
            Tiếp nhận ticket hỗ trợ, ưu tiên báo cáo an toàn trẻ em và ẩn tin
            vi phạm theo thời gian thực.
          </p>
        </div>

        {notice ? (
          <Alert
            variant={notice.variant}
            title={notice.variant === "success" ? "Thành công" : "Cần kiểm tra"}
          >
            {notice.text}
          </Alert>
        ) : null}

        <Tabs
          activeTabId={activeTab}
          onTabChange={setActiveTab}
          items={[
            {
              id: "reports",
              label: `Báo cáo vi phạm (${reports.length})`,
              content:
                reports.length === 0 ? (
                  <EmptyState
                    title="Chưa có báo cáo vi phạm nào"
                    description="Khi học sinh hoặc giáo viên gửi báo cáo từ nhóm học, báo cáo an toàn trẻ em sẽ tự động xếp lên hàng ưu tiên URGENT."
                  />
                ) : (
                  <div className="space-y-4">
                    {reports.map((rep) => (
                      <Card
                        key={rep.id}
                        className={
                          rep.priority === "URGENT"
                            ? "border-2 border-[var(--state-danger)]/50"
                            : ""
                        }
                      >
                        <CardHeader>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                variant={
                                  rep.priority === "URGENT" ? "danger" : "sun"
                                }
                              >
                                {rep.priority === "URGENT" ? (
                                  <ShieldAlert
                                    className="mr-1 h-3 w-3"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Flag
                                    className="mr-1 h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                {rep.priority} · {rep.reasonCode}
                              </Badge>
                              <Badge variant="neutral">{rep.targetType}</Badge>
                              <Badge
                                variant={
                                  rep.status === "ACTION_TAKEN"
                                    ? "mint"
                                    : rep.status === "DISMISSED"
                                      ? "neutral"
                                      : "periwinkle"
                                }
                              >
                                {rep.status}
                              </Badge>
                            </div>
                            <span className="text-xs text-[var(--text-soft)]">
                              Người báo cáo: {rep.reporterDisplayName}
                            </span>
                          </div>
                          <CardTitle className="text-base">
                            {rep.description}
                          </CardTitle>
                          {rep.targetPreview ? (
                            <CardDescription className="rounded-xl bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-ink)]">
                              Nội dung bị báo cáo: &ldquo;{rep.targetPreview}&rdquo;
                            </CardDescription>
                          ) : null}
                        </CardHeader>

                        <CardContent className="space-y-3">
                          {rep.resolutionNote ? (
                            <p className="text-xs text-[var(--text-soft)]">
                              Đã xử lý bởi{" "}
                              <strong>{rep.handlerDisplayName ?? "Admin"}</strong>:{" "}
                              {rep.resolutionNote}
                            </p>
                          ) : null}

                          {rep.status === "PENDING" ||
                          rep.status === "REVIEWING" ? (
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                              <FormField
                                id={`action-${rep.id}`}
                                label="Hành động thi hành"
                              >
                                <Select
                                  id={`action-${rep.id}`}
                                  value={selectedActions[rep.id] ?? "NONE"}
                                  onChange={(e) =>
                                    setSelectedActions((prev) => ({
                                      ...prev,
                                      [rep.id]: e.target.value as
                                        | "NONE"
                                        | "HIDE_MESSAGE"
                                        | "REMOVE_GROUP_MEMBER"
                                        | "LOCK_GROUP"
                                        | "SUSPEND_USER",
                                    }))
                                  }
                                >
                                  <option value="NONE">
                                    Chỉ ghi nhận / cảnh cáo
                                  </option>
                                  {rep.targetType === "GROUP_MESSAGE" ? (
                                    <option value="HIDE_MESSAGE">
                                      Ẩn tin nhắn chat ngay (HIDE_MESSAGE)
                                    </option>
                                  ) : null}
                                  {rep.targetType === "GROUP_MESSAGE" ? (
                                    <option value="REMOVE_GROUP_MEMBER">
                                      Gỡ người gửi khỏi nhóm
                                    </option>
                                  ) : null}
                                  <option value="LOCK_GROUP">
                                    Khóa nhóm học &amp; khóa chat
                                  </option>
                                  {isSuperAdmin ? (
                                    <option value="SUSPEND_USER">
                                      Khóa tài khoản vi phạm (SUPER_ADMIN)
                                    </option>
                                  ) : null}
                                </Select>
                              </FormField>

                              <div className="md:col-span-2">
                                <FormField
                                  id={`note-${rep.id}`}
                                  label="Lý do xử lý (bắt buộc — ghi audit log)"
                                  required
                                >
                                  <Input
                                    id={`note-${rep.id}`}
                                    value={resolutionNotes[rep.id] ?? ""}
                                    onChange={(e) =>
                                      setResolutionNotes((prev) => ({
                                        ...prev,
                                        [rep.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Ghi rõ căn cứ xử lý vi phạm..."
                                  />
                                </FormField>
                              </div>

                              <div className="flex flex-wrap gap-2 md:col-span-3">
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={busyId === rep.id}
                                  onClick={() =>
                                    void handleResolveReport(
                                      rep.id,
                                      "ACTION_TAKEN",
                                    )
                                  }
                                >
                                  Áp dụng xử lý
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={busyId === rep.id}
                                  onClick={() =>
                                    void handleResolveReport(
                                      rep.id,
                                      "DISMISSED",
                                    )
                                  }
                                >
                                  Bỏ qua (Không vi phạm)
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ),
            },
            {
              id: "tickets",
              label: `Ticket hỗ trợ (${tickets.length})`,
              content: (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  <div className="space-y-2.5 lg:col-span-1">
                    {tickets.length === 0 ? (
                      <EmptyState
                        title="Chưa có ticket hỗ trợ"
                        description="Các yêu cầu gửi từ Trung tâm trợ giúp (/help) sẽ xuất hiện tại đây."
                      />
                    ) : (
                      tickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => void openTicket(t.id)}
                          className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                            selectedTicket?.id === t.id
                              ? "border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)]/35"
                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[var(--brand-periwinkle)]">
                              {t.ticketCode}
                            </span>
                            <Badge variant="neutral">{t.status}</Badge>
                          </div>
                          <p className="mt-1 line-clamp-1 text-sm font-bold text-[var(--text-ink)]">
                            {t.subject}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--text-soft)]">
                            {t.category} · {t.messageCount} tin nhắn
                          </p>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="lg:col-span-2">
                    {selectedTicket ? (
                      <Card>
                        <CardHeader>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-base">
                              <LifeBuoy className="h-4 w-4" aria-hidden="true" />
                              {selectedTicket.ticketCode} — {selectedTicket.subject}
                            </CardTitle>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busyId === selectedTicket.id}
                                onClick={() =>
                                  void handleUpdateTicketStatus(
                                    selectedTicket.id,
                                    "RESOLVED",
                                  )
                                }
                              >
                                Đánh dấu đã giải quyết
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busyId === selectedTicket.id}
                                onClick={() =>
                                  void handleUpdateTicketStatus(
                                    selectedTicket.id,
                                    "CLOSED",
                                  )
                                }
                              >
                                Đóng ticket
                              </Button>
                            </div>
                          </div>
                          <CardDescription>
                            Email: {selectedTicket.contactEmail} · Trạng thái:{" "}
                            <strong>{selectedTicket.status}</strong>
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="max-h-[340px] space-y-2.5 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                            {selectedTicket.messages.map((m) => (
                              <div
                                key={m.id}
                                className={`rounded-xl p-3 text-sm ${
                                  m.senderType === "ADMIN"
                                    ? "bg-[var(--tint-periwinkle)]/40"
                                    : "bg-[var(--bg-surface)]"
                                }`}
                              >
                                <p className="text-xs font-bold text-[var(--text-soft)]">
                                  {m.senderType === "ADMIN"
                                    ? `Hỗ trợ viên (${m.senderDisplayName ?? "Admin"})`
                                    : m.senderDisplayName ?? "Người gửi"}{" "}
                                  ·{" "}
                                  {new Date(m.createdAt).toLocaleString("vi-VN")}
                                </p>
                                <p className="mt-1 whitespace-pre-wrap text-[var(--text-ink)]">
                                  {m.body}
                                </p>
                              </div>
                            ))}
                          </div>

                          <form onSubmit={handleReplyTicket} className="space-y-2.5">
                            <Textarea
                              aria-label="Phản hồi ticket hỗ trợ"
                              rows={3}
                              value={replyBody}
                              onChange={(e) => setReplyBody(e.target.value)}
                              placeholder="Nhập nội dung phản hồi cho người dùng..."
                            />
                            <Button
                              type="submit"
                              variant="primary"
                              disabled={
                                busyId === selectedTicket.id || !replyBody.trim()
                              }
                            >
                              <Send className="h-4 w-4" aria-hidden="true" />
                              Gửi phản hồi
                            </Button>
                          </form>
                        </CardContent>
                      </Card>
                    ) : (
                      <EmptyState
                        title="Chọn một ticket để xem chi tiết"
                        description="Bấm vào yêu cầu ở danh sách bên trái để xem toàn bộ hội thoại và gửi phản hồi."
                      />
                    )}
                  </div>
                </div>
              ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Download,
  Lock,
  RefreshCw,
  Unlock,
  X,
} from "lucide-react";
import type {
  GradebookExportJobDto,
  TeacherClassGradebookDto,
  TeacherClassGradebookStudentRowDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  type DataTableColumn,
} from "@learnchemix/ui";
import {
  decideGroupMember,
  fetchTeacherClassGradebook,
  fetchTeacherExportStatus,
  requestTeacherGradebookExport,
  rotateGroupInviteCode,
  updateGroupSettings,
  updateTeacherAssignmentStatus,
} from "@/lib/api-client/groups-teachers";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

interface TeacherClassDetailViewProps {
  groupId: string;
}

/**
 * W38 — Giáo viên Chi tiết Lớp học, Duyệt thành viên, Khóa chat, Bảng điểm & Xuất Excel.
 */
export function TeacherClassDetailView({ groupId }: TeacherClassDetailViewProps) {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [gradebook, setGradebook] =
    React.useState<TeacherClassGradebookDto | null>(null);
  const [exportJob, setExportJob] = React.useState<GradebookExportJobDto | null>(
    null,
  );
  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [message, setMessage] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setMessage("Chỉ Giáo viên chủ lớp đã xác minh mới được xem bảng điểm.");
      setViewState("forbidden");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token ?? null;
    if (!token) {
      setMessage("Bạn chưa đăng nhập tài khoản Giáo viên.");
      setViewState("forbidden");
      return;
    }
    setAccessToken(token);

    const res = await fetchTeacherClassGradebook(token, groupId);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        setMessage(res.message);
        setViewState("forbidden");
        return;
      }
      setMessage(res.message);
      setViewState("error");
      return;
    }

    setGradebook(res.data);
    setViewState("ready");
  }, [groupId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  // Poll nhẹ khi job Excel đang xử lý ở Worker
  React.useEffect(() => {
    if (
      !accessToken ||
      !exportJob ||
      exportJob.status === "COMPLETED" ||
      exportJob.status === "FAILED"
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void fetchTeacherExportStatus(accessToken, exportJob.jobId).then((res) => {
        if (res.ok) setExportJob(res.data);
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [accessToken, exportJob]);

  const handleToggleChatLock = async () => {
    if (!accessToken || !gradebook) return;
    setBusy(true);
    const res = await updateGroupSettings(accessToken, groupId, {
      isChatLocked: !gradebook.group.isChatLocked,
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: res.data.isChatLocked
        ? "Đã bật tạm khóa chat lớp khi kiểm tra."
        : "Đã mở lại chat lớp học.",
    });
    void loadData();
  };

  const handleRotateCode = async () => {
    if (!accessToken) return;
    setBusy(true);
    const res = await rotateGroupInviteCode(accessToken, groupId);
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: `Đã đổi mã mời mới: ${res.data.inviteCode}`,
    });
    void loadData();
  };

  const handleMemberDecision = async (
    memberId: string,
    decision: "APPROVE" | "REJECT",
  ) => {
    if (!accessToken) return;
    setBusy(true);
    const res = await decideGroupMember(accessToken, groupId, memberId, {
      decision,
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text:
        decision === "APPROVE"
          ? "Đã duyệt học sinh vào lớp."
          : "Đã từ chối yêu cầu tham gia lớp.",
    });
    void loadData();
  };

  const handleExportExcel = async () => {
    if (!accessToken) return;
    setBusy(true);
    setNotice(null);
    const res = await requestTeacherGradebookExport(accessToken, groupId);
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setExportJob(res.data);
  };

  const handleToggleAssignment = async (
    assignmentId: string,
    currentStatus: "OPEN" | "CLOSED",
  ) => {
    if (!accessToken) return;
    const res = await updateTeacherAssignmentStatus(accessToken, assignmentId, {
      status: currentStatus === "OPEN" ? "CLOSED" : "OPEN",
    });
    if (res.ok) void loadData();
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải chi tiết lớp học & bảng điểm..." />;
  }
  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không có quyền truy cập lớp học này"
        description={message}
        action={
          <Link
            href="/teacher"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Quay lại Không gian Giáo viên
          </Link>
        }
      />
    );
  }
  if (viewState === "error" || !gradebook) {
    return (
      <ErrorState
        title="Không thể tải bảng điểm lớp"
        description={message}
        onRetry={() => void loadData()}
      />
    );
  }

  const studentColumns: DataTableColumn<TeacherClassGradebookStudentRowDto>[] = [
    {
      key: "name",
      header: "Học sinh (Tên hiển thị)",
      cell: (row) => (
        <span className="font-bold text-[var(--text-ink)]">
          {row.displayName}
        </span>
      ),
    },
    {
      key: "submitted",
      header: "Đã nộp",
      align: "center",
      cell: (row) => (
        <span>
          {row.submittedCount}/{row.totalAssignments}
          {row.lateCount > 0 ? ` (${row.lateCount} trễ)` : ""}
        </span>
      ),
    },
    {
      key: "avg",
      header: "Điểm TB (/10)",
      align: "right",
      cell: (row) =>
        row.averageScore10 !== null ? (
          <Badge variant="mint">{row.averageScore10.toFixed(2)}</Badge>
        ) : (
          <span className="text-xs text-[var(--text-soft)]">Chưa có</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Link
            href="/teacher"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--brand-mint)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại Không gian Giáo viên
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant="mint">{gradebook.group.codeBadge}</Badge>
            <Badge variant="neutral">{gradebook.group.gradeName}</Badge>
            <Badge variant={gradebook.group.isChatLocked ? "sun" : "neutral"}>
              {gradebook.group.isChatLocked ? "Chat đang khóa" : "Chat đang mở"}
            </Badge>
          </div>
          <h1 className="mt-1 break-words text-2xl font-extrabold text-[var(--text-ink)]">
            {gradebook.group.name}
          </h1>
          <p className="text-sm text-[var(--text-soft)]">
            Mã mời lớp:{" "}
            <span className="font-mono font-bold text-[var(--text-ink)]">
              {gradebook.group.inviteCode}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void handleToggleChatLock()}
          >
            {gradebook.group.isChatLocked ? (
              <>
                <Unlock className="h-4 w-4" aria-hidden="true" />
                Mở chat lớp
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" />
                Khóa chat khi kiểm tra
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void handleRotateCode()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Đổi mã mời
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() => void handleExportExcel()}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Xuất Excel bảng điểm
          </Button>
        </div>
      </div>

      {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

      {exportJob ? (
        <Alert
          variant={
            exportJob.status === "COMPLETED"
              ? "success"
              : exportJob.status === "FAILED"
                ? "danger"
                : "info"
          }
          title="Xuất bảng điểm Excel (chạy ở Worker, tự xóa sau 15 phút)"
        >
          {exportJob.status === "COMPLETED" && exportJob.downloadUrl ? (
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <span>Tệp {exportJob.fileName} đã sẵn sàng (chỉ gồm tên hiển thị &amp; điểm).</span>
              <a
                href={exportJob.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--brand-mint)] px-3 py-1.5 text-xs font-bold text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Tải file .xlsx
              </a>
            </div>
          ) : exportJob.status === "FAILED" ? (
            <span>{exportJob.errorMessage ?? "Xuất file thất bại."}</span>
          ) : (
            <span>Đang tạo tệp bảng điểm an toàn ở Worker...</span>
          )}
        </Alert>
      ) : null}

      {/* Học sinh chờ duyệt vào lớp (QD-22) */}
      {gradebook.pendingMembers.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Yêu cầu tham gia lớp chờ duyệt ({gradebook.pendingMembers.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {gradebook.pendingMembers.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
              >
                <span className="text-sm font-bold text-[var(--text-ink)]">
                  {m.displayName}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleMemberDecision(m.id, "APPROVE")}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Duyệt
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleMemberDecision(m.id, "REJECT")}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Từ chối
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Bảng điểm học sinh */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">
            Bảng điểm lớp ({gradebook.students.length} học sinh)
          </CardTitle>
          <Link
            href={`/teacher/assign?groupId=${encodeURIComponent(groupId)}`}
            className="text-xs font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            + Giao bài mới
          </Link>
        </CardHeader>
        <CardContent>
          {gradebook.students.length === 0 ? (
            <EmptyState
              title="Lớp chưa có học sinh nào"
              description={`Chia sẻ mã mời ${gradebook.group.inviteCode ?? ""} cho học sinh để tham gia lớp học.`}
            />
          ) : (
            <DataTable
              columns={studentColumns}
              rows={gradebook.students}
              rowKey={(r) => r.studentId}
            />
          )}
        </CardContent>
      </Card>

      {/* Danh sách bài đã giao */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Bài đã giao ({gradebook.assignments.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {gradebook.assignments.length === 0 ? (
            <p className="text-sm text-[var(--text-soft)]">
              Chưa có bài giao nào cho lớp này.
            </p>
          ) : (
            gradebook.assignments.map((a) => (
              <div
                key={a.id}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="periwinkle">{a.assignmentType}</Badge>
                    <Badge variant={a.status === "OPEN" ? "mint" : "neutral"}>
                      {a.status === "OPEN" ? "Đang mở" : "Đã đóng"}
                    </Badge>
                    <span className="text-xs text-[var(--text-soft)]">
                      Đã nộp: {a.submittedCount}/{a.totalStudentsCount}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-[var(--text-ink)]">
                    {a.title}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleToggleAssignment(a.id, a.status)}
                >
                  {a.status === "OPEN" ? "Đóng bài" : "Mở lại"}
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

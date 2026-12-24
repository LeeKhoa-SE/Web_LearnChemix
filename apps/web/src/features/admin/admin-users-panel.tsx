"use client";

import * as React from "react";
import Link from "next/link";
import type {
  AdminUserListItemDto,
  CurrentUserDto,
  RoleCode,
  TeacherVerificationStatus,
  UserStatus,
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
  Input,
  LoadingState,
  Select,
  type DataTableColumn,
} from "@learnchemix/ui";
import { AdminShell, type AdminRole } from "@/components/layout";
import {
  fetchAdminUsers,
  fetchCurrentUser,
  rejectAdminTeacher,
  updateAdminUserStatus,
  verifyAdminTeacher,
} from "@/lib/api-client/auth";
import {
  adminAdjustUserXp,
  adminRebuildLeaderboard,
} from "@/lib/api-client/leaderboard";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function pickPrimaryAdminRole(roles: RoleCode[]): AdminRole | null {
  if (roles.includes("SUPER_ADMIN")) return "SUPER_ADMIN";
  if (roles.includes("SUPPORT_AGENT")) return "SUPPORT_AGENT";
  if (roles.includes("CONTENT_EDITOR")) return "CONTENT_EDITOR";
  if (roles.includes("ANALYST")) return "ANALYST";
  return null;
}

export function AdminUsersPanel() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [users, setUsers] = React.useState<AdminUserListItemDto[]>([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<UserStatus | "">("");
  const [teacherFilter, setTeacherFilter] = React.useState<
    TeacherVerificationStatus | ""
  >("");
  const [reason, setReason] = React.useState(
    "Xét duyệt theo quy trình quản trị LearnChemix",
  );

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState<string>("");
  const [errorMessage, setErrorMessage] = React.useState<string>("");
  const [feedback, setFeedback] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);
  const [xpDeltaInput, setXpDeltaInput] = React.useState<string>("20");
  const [busyRebuild, setBusyRebuild] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setForbiddenReason("Cần đăng nhập tài khoản Quản trị (có 2FA) để truy cập.");
      setViewState("forbidden");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setForbiddenReason("Bạn chưa đăng nhập tài khoản Quản trị.");
      setViewState("forbidden");
      return;
    }

    setAccessToken(token);
    const meRes = await fetchCurrentUser(token);
    if (!meRes.ok) {
      setForbiddenReason(meRes.message);
      setViewState("forbidden");
      return;
    }

    setCurrentUser(meRes.data);
    const adminRole = pickPrimaryAdminRole(meRes.data.roles);
    if (
      !adminRole ||
      (adminRole !== "SUPER_ADMIN" && adminRole !== "SUPPORT_AGENT")
    ) {
      setForbiddenReason(
        "Chỉ vai trò SUPER_ADMIN hoặc SUPPORT_AGENT mới được xem danh sách người dùng.",
      );
      setViewState("forbidden");
      return;
    }

    if (!meRes.data.mfaVerified) {
      setForbiddenReason(
        "Khu vực quản trị bắt buộc xác thực 2 yếu tố (2FA AAL2) theo QD-04.",
      );
      setViewState("forbidden");
      return;
    }

    const listRes = await fetchAdminUsers(token, {
      page,
      limit: 20,
      search: search.trim() || undefined,
      status: statusFilter || undefined,
      teacherVerificationStatus: teacherFilter || undefined,
    });

    if (!listRes.ok) {
      if (listRes.status === 401 || listRes.status === 403) {
        setForbiddenReason(listRes.message);
        setViewState("forbidden");
        return;
      }
      setErrorMessage(listRes.message);
      setViewState("error");
      return;
    }

    setUsers(listRes.data);
    setTotalPages(listRes.meta.totalPages ?? 1);
    setViewState("ready");
  }, [page, search, statusFilter, teacherFilter]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const isSuperAdmin = currentUser?.roles.includes("SUPER_ADMIN") ?? false;

  const handleToggleStatus = async (row: AdminUserListItemDto) => {
    if (!accessToken) return;
    setBusyUserId(row.id);
    setFeedback(null);
    const nextStatus = row.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    const res = await updateAdminUserStatus(accessToken, row.id, {
      status: nextStatus,
      reason: reason.trim(),
    });
    setBusyUserId(null);
    if (!res.ok) {
      setFeedback({ variant: "danger", text: res.message });
      return;
    }
    setFeedback({
      variant: "success",
      text: `Đã cập nhật trạng thái tài khoản ${row.displayName} sang ${nextStatus} và ghi audit log.`,
    });
    await loadData();
  };

  const handleTeacherDecision = async (
    row: AdminUserListItemDto,
    action: "verify" | "reject",
  ) => {
    if (!accessToken) return;
    setBusyUserId(row.id);
    setFeedback(null);
    const res =
      action === "verify"
        ? await verifyAdminTeacher(accessToken, row.id, { reason: reason.trim() })
        : await rejectAdminTeacher(accessToken, row.id, { reason: reason.trim() });
    setBusyUserId(null);
    if (!res.ok) {
      setFeedback({ variant: "danger", text: res.message });
      return;
    }
    setFeedback({
      variant: "success",
      text:
        action === "verify"
          ? `Đã duyệt Giáo viên ${row.displayName} (VERIFIED) và ghi audit log.`
          : `Đã từ chối hồ sơ Giáo viên ${row.displayName} (UNVERIFIED) và ghi audit log.`,
    });
    await loadData();
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang xác minh quyền Quản trị (RBAC + 2FA)..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không đủ quyền truy cập Quản lý người dùng"
        description={forbiddenReason}
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/account#security-2fa"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
            >
              Xác minh 2FA tại Tài khoản
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
            >
              Đăng nhập lại
            </Link>
          </div>
        }
      />
    );
  }

  if (viewState === "error" || !currentUser) {
    return (
      <ErrorState
        title="Không thể tải danh sách người dùng"
        description={errorMessage}
        onRetry={() => void loadData()}
      />
    );
  }

  const handleAdjustXp = async (row: AdminUserListItemDto) => {
    if (!accessToken) return;
    const delta = Number(xpDeltaInput);
    if (!Number.isInteger(delta) || delta === 0) {
      setFeedback({
        variant: "danger",
        text: "Số điểm XP điều chỉnh phải là số nguyên khác 0.",
      });
      return;
    }
    setBusyUserId(row.id);
    setFeedback(null);
    const res = await adminAdjustUserXp(accessToken, row.id, {
      xpDelta: delta,
      reason:
        reason.trim().length >= 5
          ? reason.trim()
          : "Điều chỉnh XP đối soát theo yêu cầu quản trị",
    });
    setBusyUserId(null);
    if (!res.ok) {
      setFeedback({ variant: "danger", text: res.message });
      return;
    }
    setFeedback({
      variant: "success",
      text: `Đã điều chỉnh ${res.data.xpDelta > 0 ? `+${res.data.xpDelta}` : res.data.xpDelta} XP cho ${row.displayName} (tổng mới: ${res.data.newTotalXp} XP, đã ghi audit log).`,
    });
  };

  const handleRebuildLeaderboard = async () => {
    if (!accessToken) return;
    setBusyRebuild(true);
    setFeedback(null);
    const res = await adminRebuildLeaderboard(accessToken);
    setBusyRebuild(false);
    if (!res.ok) {
      setFeedback({ variant: "danger", text: res.message });
      return;
    }
    setFeedback({
      variant: "success",
      text: `Đã dựng lại BXH Redis từ PostgreSQL: ${res.data.allTimeUsersIndexed} tài khoản (all-time), ${res.data.weeklyUsersIndexed} tài khoản (tuần ${res.data.periodKey}).`,
    });
  };

  const primaryRole = pickPrimaryAdminRole(currentUser.roles) ?? "SUPPORT_AGENT";

  const columns: DataTableColumn<AdminUserListItemDto>[] = [
    {
      key: "user",
      header: "Người dùng",
      cell: (row) => (
        <div>
          <p className="font-bold text-[var(--text-ink)]">{row.displayName}</p>
          <p className="text-xs text-[var(--text-soft)]">
            {row.email ?? "Ẩn theo quyền SUPPORT_AGENT"}
          </p>
        </div>
      ),
    },
    {
      key: "roles",
      header: "Vai trò",
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles.map((r) => (
            <Badge key={r} variant="periwinkle">
              {r}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "teacher",
      header: "Xác minh GV (QD-14)",
      cell: (row) =>
        row.teacherProfile ? (
          <div className="space-y-1">
            <Badge
              variant={
                row.teacherProfile.verificationStatus === "VERIFIED"
                  ? "mint"
                  : row.teacherProfile.verificationStatus === "PENDING"
                    ? "sun"
                    : "danger"
              }
            >
              {row.teacherProfile.verificationStatus}
            </Badge>
            <p className="text-xs text-[var(--text-soft)]">
              {row.teacherProfile.schoolName} · {row.teacherProfile.province}
            </p>
          </div>
        ) : (
          <span className="text-xs text-[var(--text-soft)]">—</span>
        ),
    },
    {
      key: "status",
      header: "Trạng thái",
      cell: (row) => (
        <Badge variant={row.status === "ACTIVE" ? "mint" : "danger"}>
          {row.status}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Thao tác",
      cell: (row) => (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/admin/users/${row.id}`}
            className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]/40"
          >
            Chi tiết (W26)
          </Link>
          {isSuperAdmin ? (
            <>
              {row.teacherProfile &&
              row.teacherProfile.verificationStatus !== "VERIFIED" ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busyUserId === row.id}
                  onClick={() => void handleTeacherDecision(row, "verify")}
                >
                  Duyệt GV
                </Button>
              ) : null}
              {row.teacherProfile &&
              row.teacherProfile.verificationStatus === "PENDING" ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyUserId === row.id}
                  onClick={() => void handleTeacherDecision(row, "reject")}
                >
                  Từ chối GV
                </Button>
              ) : null}
              {row.id !== currentUser.id ? (
                <Button
                  size="sm"
                  variant={row.status === "ACTIVE" ? "danger" : "secondary"}
                  disabled={busyUserId === row.id}
                  onClick={() => void handleToggleStatus(row)}
                >
                  {row.status === "ACTIVE" ? "Tạm khóa" : "Mở khóa"}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                disabled={busyUserId === row.id}
                onClick={() => void handleAdjustXp(row)}
              >
                Điều chỉnh XP
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <AdminShell
      role={primaryRole}
      displayName={currentUser.displayName}
      title="Quản lý người dùng & Xác minh Giáo viên"
      activeId="users"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-5">
        {feedback ? (
          <Alert variant={feedback.variant}>{feedback.text}</Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Bộ lọc &amp; Ghi chú kiểm toán</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Input
              aria-label="Tìm theo tên hoặc email"
              placeholder="Tìm tên hiển thị..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Lọc theo trạng thái tài khoản"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as UserStatus | "");
                setPage(1);
              }}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="DELETED">DELETED</option>
            </Select>
            <Select
              aria-label="Lọc trạng thái xác minh giáo viên"
              value={teacherFilter}
              onChange={(e) => {
                setTeacherFilter(
                  e.target.value as TeacherVerificationStatus | "",
                );
                setPage(1);
              }}
            >
              <option value="">Tất cả hồ sơ GV</option>
              <option value="PENDING">GV chờ duyệt (PENDING)</option>
              <option value="VERIFIED">GV đã duyệt (VERIFIED)</option>
              <option value="UNVERIFIED">GV chưa xác minh</option>
            </Select>
            {isSuperAdmin ? (
              <Input
                aria-label="Lý do ghi vào audit log"
                placeholder="Lý do lưu audit log..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            ) : null}
          </CardContent>
          {isSuperAdmin ? (
            <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="admin-xp-delta"
                  className="text-xs font-bold text-[var(--text-soft)]"
                >
                  Mức điều chỉnh XP (+/-):
                </label>
                <Input
                  id="admin-xp-delta"
                  type="number"
                  className="w-28"
                  value={xpDeltaInput}
                  onChange={(e) => setXpDeltaInput(e.target.value)}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busyRebuild}
                onClick={() => void handleRebuildLeaderboard()}
              >
                {busyRebuild
                  ? "Đang dựng lại BXH..."
                  : "Dựng lại BXH Redis từ PostgreSQL"}
              </Button>
            </CardContent>
          ) : null}
        </Card>

        {users.length === 0 ? (
          <EmptyState
            title="Không có tài khoản nào khớp bộ lọc"
            description="Thử thay đổi từ khóa tìm kiếm hoặc trạng thái lọc."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={users}
            rowKey={(row) => row.id}
            caption="Danh sách người dùng hệ thống LearnChemix"
          />
        )}

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Trang {page} / {totalPages}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Trang trước
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Trang sau
            </Button>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import type {
  AdminAuditLogDto,
  CurrentUserDto,
  RoleCode,
  RoleDefinitionDto,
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
  DataTable,
  EmptyState,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Tabs,
  type DataTableColumn,
} from "@learnchemix/ui";
import { AdminShell } from "@/components/layout";
import {
  fetchAdminAuditLogs,
  fetchAdminRoles,
  fetchCurrentUser,
  updateAdminUserRoles,
} from "@/lib/api-client/auth";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function AdminRolesPanel() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [roles, setRoles] = React.useState<RoleDefinitionDto[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AdminAuditLogDto[]>([]);
  const [activeTab, setActiveTab] = React.useState<"roles" | "audit">("roles");

  const [targetUserId, setTargetUserId] = React.useState("");
  const [selectedRoles, setSelectedRoles] = React.useState<RoleCode[]>([
    "STUDENT",
  ]);
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setForbiddenReason("Chỉ SUPER_ADMIN đã xác minh 2FA được truy cập.");
      setViewState("forbidden");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setForbiddenReason("Bạn chưa đăng nhập tài khoản SUPER_ADMIN.");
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
    if (!meRes.data.roles.includes("SUPER_ADMIN") || !meRes.data.mfaVerified) {
      setForbiddenReason(
        "Trang Vai trò & Bảo mật yêu cầu vai trò SUPER_ADMIN và phiên đã xác minh 2FA (AAL2).",
      );
      setViewState("forbidden");
      return;
    }

    const [rolesRes, logsRes] = await Promise.all([
      fetchAdminRoles(token),
      fetchAdminAuditLogs(token, { page: 1, limit: 25 }),
    ]);

    if (!rolesRes.ok) {
      setErrorMessage(rolesRes.message);
      setViewState("error");
      return;
    }
    if (!logsRes.ok) {
      setErrorMessage(logsRes.message);
      setViewState("error");
      return;
    }

    setRoles(rolesRes.data);
    setAuditLogs(logsRes.data);
    setViewState("ready");
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleRoleCode = (code: RoleCode) => {
    setSelectedRoles((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const handleAssignRoles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setNotice(null);

    const res = await updateAdminUserRoles(accessToken, targetUserId.trim(), {
      roleCodes: selectedRoles,
      reason: reason.trim(),
    });
    setSaving(false);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    setNotice({
      variant: "success",
      text: `Đã cập nhật vai trò RBAC cho ${res.data.displayName} và ghi nhận vào admin_audit_logs.`,
    });
    setTargetUserId("");
    setReason("");
    await loadData();
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải cấu hình RBAC và nhật ký kiểm toán..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không có quyền truy cập Vai trò & Bảo mật"
        description={forbiddenReason}
        action={
          <Link
            href="/account#security-2fa"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
          >
            Kiểm tra tài khoản &amp; 2FA
          </Link>
        }
      />
    );
  }

  if (viewState === "error" || !currentUser) {
    return (
      <ErrorState
        title="Không thể tải dữ liệu phân quyền"
        description={errorMessage}
        onRetry={() => void loadData()}
      />
    );
  }

  const auditColumns: DataTableColumn<AdminAuditLogDto>[] = [
    {
      key: "time",
      header: "Thời gian",
      cell: (row) => (
        <span className="text-xs text-[var(--text-soft)]">
          {new Date(row.createdAt).toLocaleString("vi-VN")}
        </span>
      ),
    },
    {
      key: "admin",
      header: "Quản trị viên",
      cell: (row) => (
        <span className="font-semibold text-[var(--text-ink)]">
          {row.adminDisplayName}
        </span>
      ),
    },
    {
      key: "action",
      header: "Hành động",
      cell: (row) => <Badge variant="periwinkle">{row.actionCode}</Badge>,
    },
    {
      key: "entity",
      header: "Đối tượng",
      cell: (row) => (
        <span className="font-mono text-xs text-[var(--text-soft)]">
          {row.entityType} · {row.entityId.slice(0, 8)}…
        </span>
      ),
    },
  ];

  return (
    <AdminShell
      role="SUPER_ADMIN"
      displayName={currentUser.displayName}
      title="Vai trò RBAC, 2FA & Nhật ký kiểm toán"
      activeId="roles"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-5">
        {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

        <Tabs
          activeTabId={activeTab}
          onTabChange={(val) => setActiveTab(val as "roles" | "audit")}
          ariaLabel="Chuyển giữa Danh mục RBAC và Nhật ký kiểm toán"
          items={[
            { id: "roles", label: "Danh mục RBAC & Phân quyền", content: null },
            { id: "audit", label: "Nhật ký kiểm toán bất biến", content: null },
          ]}
        />

        {activeTab === "roles" ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {roles.map((role) => (
                <Card key={role.id}>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">{role.name}</CardTitle>
                      <Badge variant={role.requiresTwoFactor ? "mint" : "neutral"}>
                        {role.requiresTwoFactor ? "Bắt buộc 2FA" : "Cổng người dùng"}
                      </Badge>
                    </div>
                    <CardDescription>
                      Mã: <strong>{role.code}</strong> · {role.userCount} tài khoản
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-[var(--text-soft)]">
                      {role.description}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Gán / Cập nhật vai trò RBAC</CardTitle>
                <CardDescription>
                  Mọi thay đổi vai trò đều được lưu vĩnh viễn vào bảng
                  `admin_audit_logs` (không thể sửa/xóa).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAssignRoles} className="space-y-4">
                  <FormField
                    id="rbac-target-user"
                    label="Mã người dùng (UUID)"
                    required
                  >
                    <Input
                      id="rbac-target-user"
                      value={targetUserId}
                      onChange={(e) => setTargetUserId(e.target.value)}
                      placeholder="00000000-0000-0000-0000-000000000000"
                    />
                  </FormField>

                  <div className="flex flex-wrap gap-2">
                    {roles.map((r) => {
                      const active = selectedRoles.includes(r.code);
                      return (
                        <button
                          key={r.code}
                          type="button"
                          onClick={() => toggleRoleCode(r.code)}
                          className={
                            active
                              ? "min-h-[44px] cursor-pointer rounded-xl border border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3.5 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
                              : "min-h-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-soft)]"
                          }
                        >
                          {r.code}
                        </button>
                      );
                    })}
                  </div>

                  <FormField
                    id="rbac-reason"
                    label="Lý do thay đổi quyền"
                    required
                  >
                    <Input
                      id="rbac-reason"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="VD: Phân công biên tập viên Hóa học lớp 10"
                    />
                  </FormField>

                  <Button type="submit" variant="primary" disabled={saving}>
                    {saving ? "Đang cập nhật quyền..." : "Cập nhật vai trò RBAC"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        ) : auditLogs.length === 0 ? (
          <EmptyState
            title="Chưa có bản ghi nhật ký kiểm toán"
            description="Các hành động đổi quyền, khóa tài khoản và duyệt giáo viên sẽ hiển thị tại đây."
          />
        ) : (
          <DataTable
            columns={auditColumns}
            rows={auditLogs}
            rowKey={(row) => row.id}
            caption="Nhật ký kiểm toán quản trị bất biến"
          />
        )}
      </div>
    </AdminShell>
  );
}

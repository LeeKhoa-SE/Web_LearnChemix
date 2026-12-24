"use client";

import * as React from "react";
import Link from "next/link";
import { Lock, Plus } from "lucide-react";
import type {
  AdminGameLevelListItemDto,
  CurrentUserDto,
  GameLevelStatus,
  RoleCode,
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
import { fetchCurrentUser } from "@/lib/api-client/auth";
import { fetchAdminGameLevels } from "@/lib/api-client/games";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function pickGamesAdminRole(roles: RoleCode[]): AdminRole | null {
  if (roles.includes("SUPER_ADMIN")) return "SUPER_ADMIN";
  if (roles.includes("CONTENT_EDITOR")) return "CONTENT_EDITOR";
  if (roles.includes("SUPPORT_AGENT")) return "SUPPORT_AGENT";
  return null;
}

const STATUS_BADGE: Record<GameLevelStatus, "neutral" | "mint" | "danger"> = {
  DRAFT: "neutral",
  PUBLISHED: "mint",
  ARCHIVED: "danger",
};

/**
 * W30 — Admin Quản lý Trò chơi & Kịch bản thí nghiệm.
 * - Bắt buộc 2FA (AAL2) + RBAC (SUPER_ADMIN / CONTENT_EDITOR ghi; SUPPORT_AGENT chỉ xem).
 * - Khóa AI khi chơi hiển thị chỉ đọc 100% bắt buộc (KHÔNG có nút tắt — QD-07).
 */
export function AdminGamesPanel() {
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [levels, setLevels] = React.useState<AdminGameLevelListItemDto[]>([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [statusFilter, setStatusFilter] = React.useState<GameLevelStatus | "">(
    "",
  );
  const [search, setSearch] = React.useState("");

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState("");

  const load = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setForbiddenReason(
        "Cần đăng nhập tài khoản Quản trị (có 2FA) để mở Quản lý trò chơi.",
      );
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

    const meRes = await fetchCurrentUser(token);
    if (!meRes.ok) {
      setForbiddenReason(meRes.message);
      setViewState("forbidden");
      return;
    }

    setCurrentUser(meRes.data);
    const role = pickGamesAdminRole(meRes.data.roles);
    if (!role || !meRes.data.mfaVerified) {
      setForbiddenReason(
        "Quản lý trò chơi yêu cầu vai trò SUPER_ADMIN, CONTENT_EDITOR hoặc SUPPORT_AGENT (chỉ xem) kèm 2FA (AAL2).",
      );
      setViewState("forbidden");
      return;
    }

    const listRes = await fetchAdminGameLevels(token, {
      page,
      limit: 20,
      status: statusFilter || undefined,
      search: search.trim() || undefined,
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

    setLevels(listRes.data);
    setTotalPages(listRes.meta.totalPages ?? 1);
    setViewState("ready");
  }, [page, statusFilter, search]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (viewState === "loading") {
    return <LoadingState title="Đang tải danh sách màn chơi CMS..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không đủ quyền truy cập Quản lý trò chơi"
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
        title="Không thể tải danh sách trò chơi"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const primaryRole = pickGamesAdminRole(currentUser.roles) ?? "SUPPORT_AGENT";
  const canEdit =
    currentUser.roles.includes("SUPER_ADMIN") ||
    currentUser.roles.includes("CONTENT_EDITOR");

  const columns: DataTableColumn<AdminGameLevelListItemDto>[] = [
    {
      key: "order",
      header: "Màn",
      cell: (row) => <Badge variant="periwinkle">#{row.unlockOrder}</Badge>,
    },
    {
      key: "title",
      header: "Tên màn chơi",
      cell: (row) => (
        <div>
          <p className="font-bold text-[var(--text-ink)]">{row.title}</p>
          <p className="font-mono text-xs text-[var(--text-soft)]">/{row.slug}</p>
        </div>
      ),
    },
    {
      key: "grade",
      header: "Khối / Độ khó",
      cell: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="neutral">{row.grade.name}</Badge>
          <Badge variant="sun">{row.difficulty}</Badge>
        </div>
      ),
    },
    {
      key: "steps",
      header: "Kịch bản & Khóa AI",
      cell: (row) => (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            {row.stepCount} bước · Base {row.baseXp} XP
          </p>
          <Badge variant="danger">
            <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
            Khóa AI 100% (chỉ đọc)
          </Badge>
        </div>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      cell: (row) => (
        <Badge variant={STATUS_BADGE[row.status]}>{row.status}</Badge>
      ),
    },
    {
      key: "actions",
      header: "Thao tác",
      cell: (row) =>
        canEdit ? (
          <Link
            href={`/admin/games/${row.id}`}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--bg-canvas)]"
          >
            Biên tập
          </Link>
        ) : (
          <span className="text-xs text-[var(--text-soft)]">Chỉ xem</span>
        ),
    },
  ];

  return (
    <AdminShell
      role={primaryRole}
      displayName={currentUser.displayName}
      title="Quản lý Trò chơi & Kịch bản 2D"
      activeId="games"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-5">
        <Alert
          variant="info"
          title="Quy tắc bảo mật hệ thống (QD-07 & QD-16)"
        >
          Chính sách <strong>Khóa AI Tutor khi đang chơi</strong> được áp dụng bắt
          buộc 100% ở tầng API (không có công tắc tắt trên Admin). Thưởng tốc độ
          tắt mặc định để học sinh quan sát kỹ hiện tượng Hóa học.
        </Alert>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--text-soft)]">
            Thêm màn chơi mới chỉ cần tạo dữ liệu kịch bản tại đây — không cần sửa
            code engine.
          </p>
          {canEdit ? (
            <Link
              href="/admin/games/new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo màn chơi mới
            </Link>
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Bộ lọc màn chơi</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Input
              aria-label="Tìm theo tên hoặc slug màn chơi"
              placeholder="Tìm tên màn chơi hoặc slug..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Lọc trạng thái màn chơi"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as GameLevelStatus | "");
                setPage(1);
              }}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="DRAFT">DRAFT</option>
              <option value="PUBLISHED">PUBLISHED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </Select>
          </CardContent>
        </Card>

        {levels.length === 0 ? (
          <EmptyState
            title="Chưa có màn chơi nào khớp bộ lọc"
            description="Tạo màn chơi mới hoặc xóa bộ lọc hiện tại."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={levels}
            rowKey={(row) => row.id}
            caption="Danh sách màn chơi mô phỏng LearnChemix"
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

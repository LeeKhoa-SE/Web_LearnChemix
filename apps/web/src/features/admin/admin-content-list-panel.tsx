"use client";

import * as React from "react";
import Link from "next/link";
import { FlaskConical, Plus, ShieldAlert } from "lucide-react";
import type {
  AdminExperimentListItemDto,
  AdminLessonListItemDto,
  CurrentUserDto,
  ExperimentMode,
  ExperimentStatus,
  GradeDto,
  LessonStatus,
  RoleCode,
} from "@learnchemix/api-contracts";
import {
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
  Tabs,
  type DataTableColumn,
} from "@learnchemix/ui";
import { AdminShell, type AdminRole } from "@/components/layout";
import { fetchCurrentUser, fetchGrades } from "@/lib/api-client/auth";
import { fetchAdminExperiments } from "@/lib/api-client/experiments";
import { fetchAdminLessons } from "@/lib/api-client/lessons";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function pickContentAdminRole(roles: RoleCode[]): AdminRole | null {
  if (roles.includes("SUPER_ADMIN")) return "SUPER_ADMIN";
  if (roles.includes("CONTENT_EDITOR")) return "CONTENT_EDITOR";
  if (roles.includes("SUPPORT_AGENT")) return "SUPPORT_AGENT";
  return null;
}

const STATUS_BADGE: Record<
  LessonStatus | ExperimentStatus,
  "neutral" | "sun" | "mint" | "danger"
> = {
  DRAFT: "neutral",
  IN_REVIEW: "sun",
  PUBLISHED: "mint",
  ARCHIVED: "danger",
};

const MODE_LABEL: Record<ExperimentMode, string> = {
  SIMULATION_2D: "Mô phỏng 2D",
  YOUTUBE_REAL: "Video YouTube",
  HYBRID: "2D + YouTube",
};

export function AdminContentListPanel() {
  const [activeTab, setActiveTab] = React.useState<"lessons" | "experiments">(
    "lessons",
  );
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [lessons, setLessons] = React.useState<AdminLessonListItemDto[]>([]);
  const [experiments, setExperiments] = React.useState<
    AdminExperimentListItemDto[]
  >([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [gradeId, setGradeId] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<LessonStatus | "">("");
  const [search, setSearch] = React.useState("");

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState("");

  const load = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setForbiddenReason("Cần đăng nhập tài khoản Quản trị (có 2FA) để mở CMS.");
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

    const [meRes, gradesRes] = await Promise.all([
      fetchCurrentUser(token),
      fetchGrades(),
    ]);
    if (!meRes.ok) {
      setForbiddenReason(meRes.message);
      setViewState("forbidden");
      return;
    }
    if (gradesRes.ok) {
      setGrades(gradesRes.data);
    }

    setCurrentUser(meRes.data);
    const role = pickContentAdminRole(meRes.data.roles);
    if (!role || !meRes.data.mfaVerified) {
      setForbiddenReason(
        "Quản lý học liệu yêu cầu vai trò SUPER_ADMIN, CONTENT_EDITOR hoặc SUPPORT_AGENT (chỉ xem) kèm phiên 2FA (AAL2).",
      );
      setViewState("forbidden");
      return;
    }

    if (activeTab === "lessons") {
      const listRes = await fetchAdminLessons(token, {
        page,
        limit: 20,
        gradeId: gradeId || undefined,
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

      setLessons(listRes.data);
      setTotalPages(listRes.meta.totalPages ?? 1);
    } else {
      const expRes = await fetchAdminExperiments(token, {
        page,
        limit: 20,
        gradeId: gradeId || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      if (!expRes.ok) {
        if (expRes.status === 401 || expRes.status === 403) {
          setForbiddenReason(expRes.message);
          setViewState("forbidden");
          return;
        }
        setErrorMessage(expRes.message);
        setViewState("error");
        return;
      }

      setExperiments(expRes.data);
      setTotalPages(expRes.meta.totalPages ?? 1);
    }

    setViewState("ready");
  }, [activeTab, page, gradeId, statusFilter, search]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (viewState === "loading") {
    return <LoadingState title="Đang tải danh sách học liệu CMS..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không đủ quyền truy cập Quản lý học liệu"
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
        title="Không thể tải danh sách học liệu"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const primaryRole = pickContentAdminRole(currentUser.roles) ?? "SUPPORT_AGENT";
  const canEdit =
    currentUser.roles.includes("SUPER_ADMIN") ||
    currentUser.roles.includes("CONTENT_EDITOR");

  const lessonColumns: DataTableColumn<AdminLessonListItemDto>[] = [
    {
      key: "title",
      header: "Bài học",
      cell: (row) => (
        <div>
          <p className="font-bold text-[var(--text-ink)]">{row.title}</p>
          <p className="font-mono text-xs text-[var(--text-soft)]">/{row.slug}</p>
        </div>
      ),
    },
    {
      key: "grade",
      header: "Khối / Chuyên đề",
      cell: (row) => (
        <div>
          <Badge variant="periwinkle">{row.grade.name}</Badge>
          <p className="mt-1 text-xs text-[var(--text-soft)]">{row.topic.title}</p>
        </div>
      ),
    },
    {
      key: "counts",
      header: "Cấu trúc",
      cell: (row) => (
        <span className="text-xs font-semibold text-[var(--text-soft)]">
          {row.sectionCount} mục · {row.resourceCount} tài liệu
        </span>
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
            href={`/admin/content/${row.id}`}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--bg-canvas)]"
          >
            Biên tập
          </Link>
        ) : (
          <span className="text-xs text-[var(--text-soft)]">Chỉ xem</span>
        ),
    },
  ];

  const experimentColumns: DataTableColumn<AdminExperimentListItemDto>[] = [
    {
      key: "title",
      header: "Thí nghiệm 2D",
      cell: (row) => (
        <div>
          <p className="font-bold text-[var(--text-ink)]">{row.title}</p>
          <p className="font-mono text-xs text-[var(--text-soft)]">
            /{row.slug} · {row.chemicalEquation}
          </p>
        </div>
      ),
    },
    {
      key: "grade",
      header: "Khối / Chế độ",
      cell: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="periwinkle">{row.grade.name}</Badge>
          <Badge variant="neutral">{MODE_LABEL[row.mode]}</Badge>
        </div>
      ),
    },
    {
      key: "safety",
      header: "An toàn & bước",
      cell: (row) => (
        <div className="space-y-1 text-xs">
          <p className="font-semibold text-[var(--text-soft)]">
            {row.stepCount} bước · {row.mediaCount} video
          </p>
          {row.hasSafetyWarning ? (
            <Badge variant="mint">Có cảnh báo an toàn</Badge>
          ) : (
            <Badge variant="danger">
              <ShieldAlert className="mr-1 h-3 w-3" aria-hidden="true" />
              Thiếu cảnh báo
            </Badge>
          )}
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
            href={`/admin/content/experiments/${row.id}`}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--bg-canvas)]"
          >
            Biên tập
          </Link>
        ) : (
          <span className="text-xs text-[var(--text-soft)]">Chỉ xem</span>
        ),
    },
  ];

  const filterCard = (
    <Card>
      <CardHeader>
        <CardTitle>
          {activeTab === "lessons"
            ? "Bộ lọc bài học lý thuyết"
            : "Bộ lọc thí nghiệm 2D & YouTube"}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Input
          aria-label="Tìm theo tiêu đề hoặc slug"
          placeholder="Tìm tiêu đề hoặc slug..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Lọc khối lớp"
          value={gradeId}
          onChange={(e) => {
            setGradeId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả khối lớp</option>
          {grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Lọc trạng thái xuất bản"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as LessonStatus | "");
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="DRAFT">DRAFT</option>
          <option value="IN_REVIEW">IN_REVIEW</option>
          <option value="PUBLISHED">PUBLISHED</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </Select>
      </CardContent>
    </Card>
  );

  const paginationBar = (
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
  );

  return (
    <AdminShell
      role={primaryRole}
      displayName={currentUser.displayName}
      title="Quản lý học liệu (CMS)"
      activeId="content"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--text-soft)]">
            Vòng đời kiểm duyệt:{" "}
            <strong>DRAFT → IN_REVIEW → PUBLISHED → ARCHIVED</strong>.
          </p>
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Link
                href="/admin/content/new"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tạo bài học mới
              </Link>
              <Link
                href="/admin/content/experiments/new"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
              >
                <FlaskConical className="h-4 w-4" aria-hidden="true" />
                Tạo thí nghiệm mới
              </Link>
            </div>
          ) : null}
        </div>

        <Tabs
          activeTabId={activeTab}
          onTabChange={(id) => {
            setActiveTab(id === "experiments" ? "experiments" : "lessons");
            setPage(1);
          }}
          items={[
            {
              id: "lessons",
              label: "Bài học lý thuyết",
              content: (
                <div className="space-y-4">
                  {filterCard}
                  {lessons.length === 0 ? (
                    <EmptyState
                      title="Chưa có bài học nào khớp bộ lọc"
                      description="Tạo bài học mới hoặc xóa bộ lọc hiện tại."
                    />
                  ) : (
                    <DataTable
                      columns={lessonColumns}
                      rows={lessons}
                      rowKey={(row) => row.id}
                      caption="Danh sách bài học CMS LearnChemix"
                    />
                  )}
                  {paginationBar}
                </div>
              ),
            },
            {
              id: "experiments",
              label: "Thí nghiệm 2D & YouTube",
              content: (
                <div className="space-y-4">
                  {filterCard}
                  {experiments.length === 0 ? (
                    <EmptyState
                      title="Chưa có thí nghiệm nào khớp bộ lọc"
                      description="Tạo thí nghiệm 2D mới hoặc xóa bộ lọc hiện tại."
                    />
                  ) : (
                    <DataTable
                      columns={experimentColumns}
                      rows={experiments}
                      rowKey={(row) => row.id}
                      caption="Danh sách thí nghiệm 2D CMS LearnChemix"
                    />
                  )}
                  {paginationBar}
                </div>
              ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookOpen,
  ClipboardPlus,
  GraduationCap,
  Plus,
  Users,
} from "lucide-react";
import type {
  CurrentUserDto,
  GradeDto,
  StudyGroupSummaryDto,
  TeacherOverviewDto,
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
  Drawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
} from "@learnchemix/ui";
import { fetchCurrentUser, fetchGrades, fetchTeacherOverview } from "@/lib/api-client/auth";
import {
  createTeacherClass,
  fetchTeacherClasses,
} from "@/lib/api-client/groups-teachers";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

/**
 * W34 — Không gian Giáo viên & Quản lý Lớp học (QD-14, QD-22).
 * Chỉ cho phép TEACHER đã VERIFIED; hiển thị trạng thái chờ duyệt nếu PENDING.
 */
export function TeacherOverviewView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<CurrentUserDto | null>(null);
  const [overview, setOverview] = React.useState<TeacherOverviewDto | null>(
    null,
  );
  const [classes, setClasses] = React.useState<StudyGroupSummaryDto[]>([]);
  const [grades, setGrades] = React.useState<GradeDto[]>([]);

  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [codeBadge, setCodeBadge] = React.useState("L8A");
  const [gradeId, setGradeId] = React.useState("");
  const [requireApproval, setRequireApproval] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "pending" | "error" | "ready"
  >("loading");
  const [message, setMessage] = React.useState("");

  const loadData = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setMessage("Vui lòng đăng nhập bằng tài khoản Giáo viên đã xác minh.");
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

    const meRes = await fetchCurrentUser(token);
    if (!meRes.ok) {
      setMessage(meRes.message);
      setViewState("forbidden");
      return;
    }
    setUser(meRes.data);

    if (!meRes.data.roles.includes("TEACHER")) {
      setMessage("Không gian này chỉ dành cho tài khoản có vai trò Giáo viên.");
      setViewState("forbidden");
      return;
    }

    if (meRes.data.teacherProfile?.verificationStatus !== "VERIFIED") {
      setViewState("pending");
      return;
    }

    const [ovRes, clsRes, gradesRes] = await Promise.all([
      fetchTeacherOverview(token),
      fetchTeacherClasses(token, { page: 1, limit: 30 }),
      fetchGrades(),
    ]);

    if (!ovRes.ok || !clsRes.ok) {
      setMessage(!ovRes.ok ? ovRes.message : clsRes.ok ? "" : clsRes.message);
      setViewState("error");
      return;
    }

    setOverview(ovRes.data);
    setClasses(clsRes.data);
    if (gradesRes.ok) {
      setGrades(gradesRes.data);
      if (gradesRes.data[0] && !gradeId) setGradeId(gradesRes.data[0].id);
    }
    setViewState("ready");
  }, [gradeId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !gradeId) return;
    setCreating(true);
    setNotice(null);
    const res = await createTeacherClass(accessToken, {
      name: name.trim(),
      codeBadge: codeBadge.trim().toUpperCase(),
      gradeId,
      maxMembers: 50,
      isChatLocked: false,
      requireMemberApproval: requireApproval,
      autoRemindDue: true,
    });
    setCreating(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setDrawerOpen(false);
    setName("");
    setNotice({
      variant: "success",
      text: `Đã tạo lớp "${res.data.name}" thành công! Mã mời: ${res.data.inviteCode ?? ""}`,
    });
    void loadData();
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang mở Không gian Giáo viên..." />;
  }
  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Chỉ dành cho Giáo viên đã xác minh"
        description={message}
        action={
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Về Tổng quan học tập
          </Link>
        }
      />
    );
  }
  if (viewState === "pending") {
    return (
      <ForbiddenState
        title="Hồ sơ Giáo viên đang chờ xác minh (QD-14)"
        description="Để bảo vệ an toàn học sinh, chỉ Giáo viên đã được Quản trị viên xác minh (VERIFIED) mới được tạo lớp học, giao bài và xem bảng điểm. Vui lòng hoàn thiện thông tin trường/tỉnh tại trang Tài khoản."
        action={
          <Link
            href="/account"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-mint)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Kiểm tra hồ sơ xác minh
          </Link>
        }
      />
    );
  }
  if (viewState === "error" || !overview || !user) {
    return (
      <ErrorState
        title="Không thể tải Không gian Giáo viên"
        description={message}
        onRetry={() => void loadData()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-[var(--text-soft)]">
        <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
          Cổng người dùng
        </Link>{" "}
        / <span className="font-bold text-[var(--text-ink)]">Không gian Giáo viên Hóa học</span>
      </p>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Badge variant="mint" className="max-w-full whitespace-normal text-left">
            <GraduationCap className="mr-1 inline h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            VAI TRÒ GIÁO VIÊN · ĐÃ XÁC MINH ({overview.schoolName})
          </Badge>
          <h1 className="mt-2 break-words font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[32px]">
            Không gian Giáo viên · {user.displayName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-soft)]">
            Quản lý lớp học, giao 4 loại học liệu (Quiz, Bài học, Game, Thí
            nghiệm 2D) và theo dõi bảng điểm học sinh theo thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/lessons?mode=teacher"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
          >
            <BookOpen className="h-4 w-4 text-[var(--brand-mint)]" aria-hidden="true" />
            Học liệu &amp; Giáo án
          </Link>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDrawerOpen(true)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tạo lớp / nhóm học
          </Button>
          <Link
            href="/teacher/assign"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--brand-coral)] px-5 py-2 text-sm font-extrabold text-white shadow-xs hover:opacity-95"
          >
            <ClipboardPlus className="h-4 w-4" aria-hidden="true" />
            Giao bài cho lớp →
          </Link>
        </div>
      </div>

      {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

      {/* Chỉ số tổng quan */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="min-w-0">
          <CardContent className="pt-5">
            <p className="text-xs font-bold text-[var(--text-soft)]">
              Lớp đang hoạt động
            </p>
            <p className="mt-1 text-3xl font-extrabold text-[var(--brand-mint)]">
              {overview.classCount}
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="pt-5">
            <p className="text-xs font-bold text-[var(--text-soft)]">
              Bài tập đang mở
            </p>
            <p className="mt-1 text-3xl font-extrabold text-[var(--brand-periwinkle)]">
              {overview.activeAssignmentsCount}
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="pt-5">
            <p className="text-xs font-bold text-[var(--text-soft)]">
              Đơn vị công tác
            </p>
            <p className="mt-1 truncate text-base font-extrabold text-[var(--text-ink)]">
              {overview.schoolName}
            </p>
            <p className="text-xs text-[var(--text-soft)]">{overview.province}</p>
          </CardContent>
        </Card>
      </div>

      {/* Danh sách lớp học */}
      <div className="space-y-3">
        <h2 className="text-lg font-extrabold text-[var(--text-ink)]">
          Danh sách lớp học của bạn ({classes.length})
        </h2>

        {classes.length === 0 ? (
          <EmptyState
            title="Chưa có lớp học nào"
            description="Tạo lớp học đầu tiên để nhận mã mời 10 ký tự cho học sinh và bắt đầu giao bài."
            action={
              <Button
                type="button"
                variant="primary"
                onClick={() => setDrawerOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tạo lớp học đầu tiên
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {classes.map((cls) => (
              <Card key={cls.id} className="flex min-w-0 flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="mint">{cls.codeBadge}</Badge>
                    <Badge variant="neutral">{cls.gradeName}</Badge>
                    {cls.pendingMembersCount > 0 ? (
                      <Badge variant="sun">
                        {cls.pendingMembersCount} chờ duyệt
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle className="mt-2 break-words text-base">{cls.name}</CardTitle>
                  <CardDescription>
                    Mã mời:{" "}
                    <span className="font-mono font-bold text-[var(--text-ink)]">
                      {cls.inviteCode}
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-soft)]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {cls.activeMembersCount}/{cls.maxMembers} thành viên
                    </span>
                    <span>{cls.openAssignmentsCount} bài tập mở</span>
                  </div>
                  <Link
                    href={`/teacher/classes/${cls.id}`}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-mint)] px-4 py-2 text-xs font-extrabold text-white hover:opacity-95"
                  >
                    Chi tiết lớp &amp; Bảng điểm
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Tạo lớp học Hóa học mới"
        side="right"
      >
        <form onSubmit={(e) => void handleCreateClass(e)} className="space-y-4">
          <FormField label="Tên lớp học" id="teacher-class-name" required>
            <Input
              id="teacher-class-name"
              required
              minLength={3}
              maxLength={150}
              placeholder="VD: Lớp 8A1 — Hóa học HK1"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>

          <FormField label="Mã lớp ngắn" id="teacher-class-badge" required>
            <Input
              id="teacher-class-badge"
              required
              minLength={2}
              maxLength={16}
              value={codeBadge}
              onChange={(e) => setCodeBadge(e.target.value.toUpperCase())}
            />
          </FormField>

          <FormField label="Khối lớp" id="teacher-class-grade" required>
            <Select
              id="teacher-class-grade"
              value={gradeId}
              onChange={(e) => setGradeId(e.target.value)}
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </FormField>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--text-ink)]">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
            />
            Bật duyệt thành viên mới trước khi vào lớp (QD-22)
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDrawerOpen(false)}
            >
              Đóng
            </Button>
            <Button type="submit" variant="primary" disabled={creating}>
              {creating ? "Đang tạo lớp..." : "Tạo lớp ngay"}
            </Button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  KeyRound,
  RefreshCw,
  Users,
} from "lucide-react";
import type {
  StudentAssignmentItemDto,
  StudyGroupSummaryDto,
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
  LoadingState,
  Tabs,
} from "@learnchemix/ui";
import {
  fetchMyGroups,
  fetchStudentAssignments,
  syncStudentAssignmentSubmission,
} from "@/lib/api-client/groups-teachers";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

const TYPE_LABEL = {
  QUIZ: "Bộ Quiz",
  LESSON: "Bài học",
  GAME_LEVEL: "Trò chơi",
  EXPERIMENT: "Thí nghiệm 2D",
} as const;

const SUB_STATUS_LABEL = {
  NOT_STARTED: "Chưa làm",
  IN_PROGRESS: "Đang làm",
  SUBMITTED: "Đã nộp",
  LATE: "Nộp trễ",
} as const;

/**
 * W07 — Nhóm học tập & Bài tập được giáo viên giao (QD-11, QD-22).
 */
export function GroupsListView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<"groups" | "assignments">("groups");
  const [groups, setGroups] = React.useState<StudyGroupSummaryDto[]>([]);
  const [assignments, setAssignments] = React.useState<
    StudentAssignmentItemDto[]
  >([]);
  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);
  const [syncingId, setSyncingId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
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

    const [groupsRes, assignRes] = await Promise.all([
      fetchMyGroups(token, { page: 1, limit: 30 }),
      fetchStudentAssignments(token, { page: 1, limit: 30 }),
    ]);

    if (!groupsRes.ok) {
      if (groupsRes.status === 401) {
        setViewState("unauthenticated");
        return;
      }
      setErrorMessage(groupsRes.message);
      setViewState("error");
      return;
    }

    setGroups(groupsRes.data);
    if (assignRes.ok) setAssignments(assignRes.data);
    setViewState("ready");
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSync = async (assignmentId: string) => {
    if (!accessToken) return;
    setSyncingId(assignmentId);
    setNotice(null);
    const res = await syncStudentAssignmentSubmission(accessToken, assignmentId);
    setSyncingId(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: `Đã cập nhật trạng thái nộp bài: ${SUB_STATUS_LABEL[res.data.status]}${
        res.data.score10 !== null ? ` (${res.data.score10.toFixed(2)}/10)` : ""
      }.`,
    });
    void loadData();
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải danh sách nhóm học & bài tập..." />;
  }
  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để tham gia Nhóm học & Lớp học"
        description="Vui lòng đăng nhập để xem nhóm học, nhập mã mời lớp học của giáo viên và theo dõi bài tập được giao."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập ngay
          </Link>
        }
      />
    );
  }
  if (viewState === "error") {
    return (
      <ErrorState
        title="Không thể tải nhóm học tập"
        description={errorMessage}
        onRetry={() => void loadData()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-[var(--text-soft)]">
        <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
          Trang chủ
        </Link>{" "}
        / <span className="font-bold text-[var(--text-ink)]">Nhóm học tập</span>
      </p>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[32px]">
            Nhóm học tập &amp; Phòng chơi chung
          </h1>
          <p className="mt-1 text-sm text-[var(--text-soft)]">
            Tạo nhóm học cùng lớp, chia sẻ mã mời, làm thí nghiệm đồng bộ và
            theo dõi bài tập được giáo viên giao.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/groups/join"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Nhập mã tham gia
          </Link>
          <Link
            href="/groups/join"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:opacity-95"
          >
            + Tạo nhóm mới
          </Link>
        </div>
      </div>

      {/* 3 thẻ KPI chuẩn Figma W07 (103:1726) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Nhóm đang tham gia
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {groups.length} nhóm
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--state-leaf)]">
            Riêng tư mặc định · Mã mời ngẫu nhiên
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Thành viên trong nhóm
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {groups.reduce((acc, g) => acc + g.activeMembersCount, 0)} bạn
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--state-leaf)]">
            Tổng thành viên đang hoạt động
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <p className="text-xs font-semibold text-[var(--text-soft)]">
            Bài tập được giao
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-heading)] text-2xl font-extrabold text-[var(--brand-periwinkle)]">
            {assignments.length} bài tập
          </p>
          <p className="mt-1 text-xs font-bold text-[var(--state-leaf)]">
            Đồng bộ tự động vào bảng điểm lớp
          </p>
        </div>
      </div>

      {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

      <Tabs
        activeTabId={tab}
        onTabChange={(v: string) => setTab(v as "groups" | "assignments")}
        items={[
          {
            id: "groups",
            label: `Nhóm & Lớp của tôi (${groups.length})`,
            content: null,
          },
          {
            id: "assignments",
            label: `Bài tập được giao (${assignments.length})`,
            content: null,
          },
        ]}
      />

      {tab === "groups" ? (
        groups.length === 0 ? (
          <EmptyState
            title="Bạn chưa tham gia nhóm hay lớp học nào"
            description="Nhập mã mời từ giáo viên hoặc tạo một nhóm học Hóa riêng tư cùng bạn bè."
            action={
              <Link
                href="/groups/join"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
              >
                Nhập mã mời / Tạo nhóm
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {groups.map((g) => (
              <Card key={g.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="periwinkle">{g.codeBadge}</Badge>
                    <Badge variant="neutral">{g.gradeName}</Badge>
                    {g.myMembershipStatus === "PENDING" ? (
                      <Badge variant="sun">Chờ duyệt</Badge>
                    ) : (
                      <Badge variant="mint">Đang tham gia</Badge>
                    )}
                  </div>
                  <CardTitle className="mt-2 text-base">{g.name}</CardTitle>
                  <CardDescription>
                    Chủ nhóm/GV: {g.ownerDisplayName}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-soft)]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {g.activeMembersCount}/{g.maxMembers} thành viên
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {g.openAssignmentsCount} bài tập mở
                    </span>
                  </div>

                  {g.inviteCode ? (
                    <p className="rounded-lg bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs font-bold text-[var(--text-ink)]">
                      Mã mời: {g.inviteCode}
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-2">
                    {g.myMembershipStatus === "ACTIVE" ? (
                      <Link
                        href={`/groups/${g.id}`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-3.5 py-2 text-xs font-bold text-white hover:opacity-95"
                      >
                        Vào không gian nhóm &amp; Phòng chơi
                      </Link>
                    ) : null}
                    {g.myRole === "OWNER" ? (
                      <Link
                        href={`/teacher/classes/${g.id}`}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                      >
                        Mở bảng điểm &amp; quản lý lớp
                      </Link>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : assignments.length === 0 ? (
        <EmptyState
          title="Chưa có bài tập nào được giao"
          description="Khi giáo viên giao bài Quiz, bài học, thí nghiệm 2D hoặc trò chơi cho lớp của bạn, bài tập sẽ hiển thị tại đây."
        />
      ) : (
        <div className="space-y-3">
          {assignments.map((a) => (
            <Card key={a.assignmentId}>
              <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="periwinkle">
                      {TYPE_LABEL[a.assignmentType]}
                    </Badge>
                    <Badge variant="neutral">{a.groupName}</Badge>
                    <Badge
                      variant={
                        a.submissionStatus === "SUBMITTED"
                          ? "mint"
                          : a.submissionStatus === "LATE"
                            ? "sun"
                            : "neutral"
                      }
                    >
                      {SUB_STATUS_LABEL[a.submissionStatus]}
                    </Badge>
                    {a.score10 !== null ? (
                      <Badge variant="mint">{a.score10.toFixed(2)}/10</Badge>
                    ) : null}
                  </div>
                  <p className="text-base font-extrabold text-[var(--text-ink)]">
                    {a.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-soft)]">
                    {a.dueAt ? (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Hạn: {new Date(a.dueAt).toLocaleString("vi-VN")}
                      </span>
                    ) : null}
                    {a.assignmentType === "QUIZ" ? (
                      <span>
                        Lượt làm: {a.attemptsUsed}/{a.maxAttempts}
                      </span>
                    ) : null}
                  </div>
                  {a.teacherFeedback ? (
                    <p className="rounded-lg bg-[var(--tint-mint)]/50 px-3 py-1.5 text-xs font-semibold text-[var(--text-ink)]">
                      Nhận xét GV: {a.teacherFeedback}
                    </p>
                  ) : null}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    href={a.targetHref}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-xs font-bold text-white"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Mở bài tập
                  </Link>
                  {a.assignmentType !== "QUIZ" ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={syncingId === a.assignmentId}
                      onClick={() => void handleSync(a.assignmentId)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Xác nhận nộp
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

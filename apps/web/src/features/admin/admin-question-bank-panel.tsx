"use client";

import * as React from "react";
import Link from "next/link";
import {
  Ban,
  CheckCircle2,
  Edit3,
  Lock,
  Plus,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  AccessTier,
  AdminBankQuestionDto,
  AdminPendingPublicQuizDto,
  CurrentUserDto,
  GradeDto,
  QuestionDifficulty,
  QuizOptionKey,
  RoleCode,
  TopicDto,
} from "@learnchemix/api-contracts";
import { checkChemicalEquation } from "@learnchemix/shared-validation";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
  Tabs,
  Textarea,
  type DataTableColumn,
} from "@learnchemix/ui";
import { AdminShell, type AdminRole } from "@/components/layout";
import { fetchCurrentUser, fetchGrades } from "@/lib/api-client/auth";
import { fetchTopics } from "@/lib/api-client/lessons";
import {
  approveAdminBankQuestion,
  createAdminBankQuestion,
  deactivateAdminBankQuestion,
  fetchAdminPendingPublicQuizzes,
  fetchAdminQuestionBank,
  moderateAdminPublicQuiz,
  updateAdminBankQuestion,
} from "@/lib/api-client/quizzes";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import { DIFFICULTY_LABELS } from "@/features/quizzes/quiz-labels";

function pickBankAdminRole(roles: RoleCode[]): AdminRole | null {
  if (roles.includes("SUPER_ADMIN")) return "SUPER_ADMIN";
  if (roles.includes("CONTENT_EDITOR")) return "CONTENT_EDITOR";
  if (roles.includes("SUPPORT_AGENT")) return "SUPPORT_AGENT";
  return null;
}

interface EditorOptionState {
  optionKey: QuizOptionKey;
  contentText: string;
  isCorrect: boolean;
}

const DEFAULT_OPTIONS: EditorOptionState[] = [
  { optionKey: "A", contentText: "", isCorrect: true },
  { optionKey: "B", contentText: "", isCorrect: false },
  { optionKey: "C", contentText: "", isCorrect: false },
  { optionKey: "D", contentText: "", isCorrect: false },
];

/**
 * W41* (QD-18) — Admin Quản lý Ngân hàng câu hỏi & Kiểm duyệt Quiz công khai.
 * - Bắt buộc 2FA (AAL2) + RBAC (SUPER_ADMIN / CONTENT_EDITOR đọc-ghi; SUPPORT_AGENT chỉ xem).
 * - Bảo toàn bất biến QD-13: cảnh báo rõ và tự động Supersede khi sửa câu đã có lượt làm.
 * - Tích hợp kiểm tra cân bằng phương trình Hóa học ngay trên giao diện biên tập.
 */
export function AdminQuestionBankPanel() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [topics, setTopics] = React.useState<TopicDto[]>([]);

  const [activeTab, setActiveTab] = React.useState<"bank" | "pending">("bank");
  const [questions, setQuestions] = React.useState<AdminBankQuestionDto[]>([]);
  const [pendingQuizzes, setPendingQuizzes] = React.useState<
    AdminPendingPublicQuizDto[]
  >([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [gradeFilter, setGradeFilter] = React.useState("");
  const [difficultyFilter, setDifficultyFilter] = React.useState<
    QuestionDifficulty | ""
  >("");
  const [approvedFilter, setApprovedFilter] = React.useState<
    "" | "true" | "false"
  >("");
  const [search, setSearch] = React.useState("");

  // Drawer tạo / sửa câu hỏi
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [editingQuestion, setEditingQuestion] =
    React.useState<AdminBankQuestionDto | null>(null);
  const [formGradeId, setFormGradeId] = React.useState("");
  const [formTopicId, setFormTopicId] = React.useState("");
  const [formDifficulty, setFormDifficulty] =
    React.useState<QuestionDifficulty>("UNDERSTANDING");
  const [formAccessTier, setFormAccessTier] =
    React.useState<AccessTier>("FREE");
  const [formPrompt, setFormPrompt] = React.useState("");
  const [formExplanation, setFormExplanation] = React.useState("");
  const [formOptions, setFormOptions] =
    React.useState<EditorOptionState[]>(DEFAULT_OPTIONS);
  const [equationInput, setEquationInput] = React.useState("");
  const [equationCheckMsg, setEquationCheckMsg] = React.useState<{
    balanced: boolean;
    text: string;
  } | null>(null);

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger" | "warning";
    text: string;
  } | null>(null);
  const [saving, setSaving] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setForbiddenReason(
        "Cần đăng nhập tài khoản Quản trị (có 2FA) để mở Ngân hàng câu hỏi.",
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
    setAccessToken(token);

    const adminRole = pickBankAdminRole(meRes.data.roles);
    if (!adminRole) {
      setForbiddenReason(
        "Tài khoản của bạn không có quyền truy cập Ngân hàng câu hỏi (chỉ SUPER_ADMIN, CONTENT_EDITOR, SUPPORT_AGENT).",
      );
      setViewState("forbidden");
      return;
    }

    if (!meRes.data.mfaVerified) {
      setForbiddenReason(
        "Tài khoản Quản trị bắt buộc xác minh 2FA (AAL2) trước khi truy cập Ngân hàng câu hỏi.",
      );
      setViewState("forbidden");
      return;
    }

    const [gradesRes, topicsRes, bankRes, pendingRes] = await Promise.all([
      fetchGrades(),
      fetchTopics(),
      fetchAdminQuestionBank(token, {
        page,
        limit: 15,
        gradeId: gradeFilter || undefined,
        difficulty: difficultyFilter || undefined,
        isApproved:
          approvedFilter === "" ? undefined : approvedFilter === "true",
        search: search.trim() || undefined,
      }),
      fetchAdminPendingPublicQuizzes(token, 1, 20),
    ]);

    if (!bankRes.ok) {
      if (bankRes.status === 403) {
        setForbiddenReason(bankRes.message);
        setViewState("forbidden");
        return;
      }
      setErrorMessage(bankRes.message);
      setViewState("error");
      return;
    }

    if (gradesRes.ok) setGrades(gradesRes.data);
    if (topicsRes.ok) setTopics(topicsRes.data);
    setQuestions(bankRes.data);
    setTotalPages(bankRes.meta?.totalPages ?? 1);
    if (pendingRes.ok) setPendingQuizzes(pendingRes.data);
    setViewState("ready");
  }, [page, gradeFilter, difficultyFilter, approvedFilter, search]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const adminRole = currentUser ? pickBankAdminRole(currentUser.roles) : null;
  const canWrite =
    adminRole === "SUPER_ADMIN" || adminRole === "CONTENT_EDITOR";

  const formTopics = React.useMemo(
    () => topics.filter((t) => t.gradeId === formGradeId),
    [topics, formGradeId],
  );

  const openCreateDrawer = () => {
    const defaultGradeId = grades[0]?.id ?? "";
    const defaultTopicId =
      topics.find((t) => t.gradeId === defaultGradeId)?.id ?? "";
    setEditingQuestion(null);
    setFormGradeId(defaultGradeId);
    setFormTopicId(defaultTopicId);
    setFormDifficulty("UNDERSTANDING");
    setFormAccessTier("FREE");
    setFormPrompt("");
    setFormExplanation("");
    setFormOptions(DEFAULT_OPTIONS.map((o) => ({ ...o })));
    setEquationInput("");
    setEquationCheckMsg(null);
    setDrawerOpen(true);
  };

  const openEditDrawer = (q: AdminBankQuestionDto) => {
    setEditingQuestion(q);
    setFormGradeId(q.gradeId);
    setFormTopicId(q.topicId);
    setFormDifficulty(q.difficulty);
    setFormAccessTier(q.accessTier);
    setFormPrompt(q.promptMarkdown);
    setFormExplanation(q.explanationMarkdown);
    setFormOptions(
      q.options.map((o) => ({
        optionKey: o.optionKey,
        contentText: o.contentText,
        isCorrect: o.isCorrect,
      })),
    );
    setEquationInput("");
    setEquationCheckMsg(null);
    setDrawerOpen(true);
  };

  const handleCheckEquation = () => {
    if (!equationInput.trim()) return;
    const res = checkChemicalEquation(equationInput.trim());
    const mismatchList = res.imbalancedElements
      ? Object.entries(res.imbalancedElements)
          .map(([el, c]) => `${el}: trái ${c.left} ≠ phải ${c.right}`)
          .join(", ")
      : "";
    setEquationCheckMsg({
      balanced: res.balanced,
      text: res.balanced
        ? "Phương trình CÂN BẰNG nguyên tố (đạt chuẩn GDPT 2018)."
        : `Chưa cân bằng: ${res.parseError ?? mismatchList}`,
    });
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !canWrite) return;
    setSaving(true);
    setNotice(null);

    const payload = {
      gradeId: formGradeId,
      topicId: formTopicId,
      difficulty: formDifficulty,
      accessTier:
        formDifficulty === "HIGH_APPLICATION" ? "PREMIUM" : formAccessTier,
      promptMarkdown: formPrompt.trim(),
      explanationMarkdown: formExplanation.trim(),
      options: formOptions.map((o) => ({
        optionKey: o.optionKey,
        contentText: o.contentText.trim(),
        isCorrect: o.isCorrect,
      })),
    };

    if (editingQuestion) {
      const res = await updateAdminBankQuestion(
        accessToken,
        editingQuestion.id,
        payload,
      );
      setSaving(false);
      if (!res.ok) {
        setNotice({ variant: "danger", text: res.message });
        return;
      }
      setDrawerOpen(false);
      setNotice({
        variant: res.data.supersededOldQuestionId ? "warning" : "success",
        text: res.data.supersededOldQuestionId
          ? `Câu hỏi cũ đã có lượt làm nên được giữ nguyên lịch sử (is_active=false) và tạo phiên bản mới (${res.data.question.id.slice(0, 8)}…) theo QD-13.`
          : "Đã cập nhật câu hỏi thành công.",
      });
      void loadData();
      return;
    }

    const res = await createAdminBankQuestion(accessToken, payload);
    setSaving(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setDrawerOpen(false);
    setNotice({
      variant: "success",
      text: "Đã thêm câu hỏi mới (trạng thái Chờ duyệt). Hãy duyệt để đưa vào nguồn sinh Quiz ngẫu nhiên.",
    });
    void loadData();
  };

  const handleToggleApprove = async (q: AdminBankQuestionDto) => {
    if (!accessToken || !canWrite) return;
    setNotice(null);
    const res = await approveAdminBankQuestion(accessToken, q.id, {
      isApproved: !q.isApproved,
    });
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: res.data.isApproved
        ? "Đã duyệt câu hỏi vào ngân hàng chuẩn (đã ghi audit log)."
        : "Đã hủy duyệt câu hỏi.",
    });
    void loadData();
  };

  const handleDeactivate = async (q: AdminBankQuestionDto) => {
    if (!accessToken || !canWrite) return;
    setNotice(null);
    const res = await deactivateAdminBankQuestion(accessToken, q.id);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: "Đã ngừng sử dụng câu hỏi (is_active = false, bảo toàn lịch sử làm bài).",
    });
    void loadData();
  };

  const handleModerateQuiz = async (
    quizId: string,
    decision: "APPROVE" | "REJECT",
  ) => {
    if (!accessToken || !canWrite) return;
    setNotice(null);
    const res = await moderateAdminPublicQuiz(accessToken, quizId, {
      decision,
    });
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text:
        decision === "APPROVE"
          ? "Đã duyệt bộ Quiz công khai (PUBLISHED)."
          : "Đã từ chối công khai bộ Quiz (chuyển về Riêng tư).",
    });
    void loadData();
  };

  if (viewState === "loading") {
    return (
      <div className="mx-auto max-w-[1200px] p-6">
        <LoadingState title="Đang xác minh quyền 2FA & nạp Ngân hàng câu hỏi..." />
      </div>
    );
  }

  if (viewState === "forbidden" || !currentUser || !adminRole) {
    return (
      <div className="mx-auto max-w-[960px] p-6">
        <ForbiddenState
          title="Không có quyền truy cập Ngân hàng câu hỏi"
          description={forbiddenReason}
          action={
            <Link
              href="/account"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Mở trang Tài khoản &amp; 2FA
            </Link>
          }
        />
      </div>
    );
  }

  if (viewState === "error") {
    return (
      <div className="mx-auto max-w-[960px] p-6">
        <ErrorState
          title="Lỗi tải Ngân hàng câu hỏi"
          description={errorMessage}
          onRetry={() => void loadData()}
        />
      </div>
    );
  }

  const columns: DataTableColumn<AdminBankQuestionDto>[] = [
    {
      key: "prompt",
      header: "Nội dung câu hỏi",
      cell: (row) => (
        <div className="max-w-md space-y-1">
          <p className="line-clamp-2 text-sm font-bold text-[var(--text-ink)]">
            {row.promptMarkdown}
          </p>
          <p className="text-xs text-[var(--text-soft)]">
            {row.gradeName} · {row.topicTitle}
          </p>
          {row.supersededById ? (
            <Badge variant="neutral">
              Đã thay thế bởi #{row.supersededById.slice(0, 8)}
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "difficulty",
      header: "Mức độ / Gói",
      cell: (row) => (
        <div className="flex flex-col gap-1">
          <Badge
            variant={row.difficulty === "HIGH_APPLICATION" ? "sun" : "periwinkle"}
          >
            {DIFFICULTY_LABELS[row.difficulty]}
          </Badge>
          <Badge variant={row.accessTier === "PREMIUM" ? "sun" : "neutral"}>
            {row.accessTier}
          </Badge>
        </div>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      cell: (row) => (
        <div className="flex flex-col gap-1">
          <Badge variant={row.isApproved ? "mint" : "sun"}>
            {row.isApproved ? "Đã duyệt" : "Chờ duyệt"}
          </Badge>
          {!row.isActive ? (
            <Badge variant="danger">Ngừng dùng</Badge>
          ) : null}
          {row.isImmutableDueToAttempts ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8A5600]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {row.usedInAttemptsCount} lượt làm (QD-13)
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Thao tác",
      cell: (row) =>
        canWrite ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openEditDrawer(row)}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              {row.isImmutableDueToAttempts ? "Sửa (Tạo bản mới)" : "Sửa"}
            </Button>
            {row.isActive ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleToggleApprove(row)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {row.isApproved ? "Hủy duyệt" : "Duyệt"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleDeactivate(row)}
                >
                  <Ban className="h-3.5 w-3.5 text-[var(--state-danger)]" aria-hidden="true" />
                  Ngừng dùng
                </Button>
              </>
            ) : null}
          </div>
        ) : (
          <span className="text-xs text-[var(--text-soft)]">Chỉ xem</span>
        ),
    },
  ];

  return (
    <AdminShell
      role={adminRole}
      activeId="question-bank"
      title="Ngân hàng Câu hỏi & Kiểm duyệt Quiz"
      displayName={currentUser.displayName}
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-[var(--text-soft)]">
              Chuẩn GDPT 2018 (danh pháp IUPAC tiếng Anh, 24,79 L/mol). Mọi câu hỏi
              đã phát sinh lượt làm sẽ tự động tạo phiên bản mới khi chỉnh sửa (QD-13).
            </p>
          </div>
          {canWrite ? (
            <Button type="button" variant="primary" onClick={openCreateDrawer}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm câu hỏi mới
            </Button>
          ) : null}
        </div>

        {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

        <Tabs
          activeTabId={activeTab}
          onTabChange={(v: string) => setActiveTab(v as "bank" | "pending")}
          items={[
            { id: "bank", label: "Ngân hàng câu hỏi", content: null },
            {
              id: "pending",
              label: `Kiểm duyệt Quiz công khai (${pendingQuizzes.length})`,
              content: null,
            },
          ]}
        />

        {activeTab === "bank" ? (
          <Card>
            <CardHeader className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Select
                  aria-label="Lọc khối lớp"
                  value={gradeFilter}
                  onChange={(e) => {
                    setGradeFilter(e.target.value);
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
                  aria-label="Lọc mức độ"
                  value={difficultyFilter}
                  onChange={(e) => {
                    setDifficultyFilter(
                      e.target.value as QuestionDifficulty | "",
                    );
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả mức độ</option>
                  {(
                    [
                      "RECOGNITION",
                      "UNDERSTANDING",
                      "APPLICATION",
                      "HIGH_APPLICATION",
                    ] as const
                  ).map((d) => (
                    <option key={d} value={d}>
                      {DIFFICULTY_LABELS[d]}
                    </option>
                  ))}
                </Select>

                <Select
                  aria-label="Lọc trạng thái duyệt"
                  value={approvedFilter}
                  onChange={(e) => {
                    setApprovedFilter(e.target.value as "" | "true" | "false");
                    setPage(1);
                  }}
                >
                  <option value="">Tất cả trạng thái duyệt</option>
                  <option value="true">Đã duyệt</option>
                  <option value="false">Chờ duyệt</option>
                </Select>

                <Input
                  aria-label="Tìm câu hỏi"
                  placeholder="Tìm nội dung câu hỏi..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {questions.length === 0 ? (
                <EmptyState
                  title="Chưa có câu hỏi phù hợp"
                  description="Thay đổi bộ lọc hoặc thêm câu hỏi Hóa học mới vào ngân hàng."
                />
              ) : (
                <DataTable
                  columns={columns}
                  rows={questions}
                  rowKey={(r) => r.id}
                />
              )}

              {totalPages > 1 ? (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Trang trước
                  </Button>
                  <span className="text-xs font-bold text-[var(--text-soft)]">
                    Trang {page} / {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Trang sau
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : pendingQuizzes.length === 0 ? (
          <EmptyState
            title="Không có bộ Quiz công khai nào đang chờ duyệt"
            description="Tất cả các bộ Quiz tự soạn yêu cầu hiển thị công khai đã được xử lý."
          />
        ) : (
          <div className="space-y-4">
            {pendingQuizzes.map((qz) => (
              <Card key={qz.id}>
                <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="sun">Chờ kiểm duyệt (IN_REVIEW)</Badge>
                      <Badge variant="periwinkle">{qz.gradeName}</Badge>
                      <span className="text-xs text-[var(--text-soft)]">
                        Tác giả: {qz.creatorDisplayName} · {qz.questionCount} câu
                      </span>
                    </div>
                    <CardTitle className="mt-1 text-base">{qz.title}</CardTitle>
                  </div>
                  {canWrite ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => void handleModerateQuiz(qz.id, "APPROVE")}
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        Duyệt công khai
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => void handleModerateQuiz(qz.id, "REJECT")}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        Từ chối
                      </Button>
                    </div>
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {qz.questions.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                    >
                      <p className="font-bold text-[var(--text-ink)]">
                        Câu {q.orderIndex}: {q.customPrompt}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {q.options.map((o) => (
                          <Badge
                            key={o.optionKey}
                            variant={o.isCorrect ? "mint" : "neutral"}
                          >
                            {o.optionKey}: {o.contentText}
                            {o.isCorrect ? " (Đúng)" : ""}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Drawer tạo / sửa câu hỏi */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={
          editingQuestion
            ? editingQuestion.isImmutableDueToAttempts
              ? "Tạo phiên bản thay thế (QD-13)"
              : "Chỉnh sửa câu hỏi ngân hàng"
            : "Thêm câu hỏi mới vào Ngân hàng"
        }
        side="right"
      >
        <form onSubmit={(e) => void handleSaveQuestion(e)} className="space-y-4">
          {editingQuestion?.isImmutableDueToAttempts ? (
            <Alert variant="warning" title="Bảo toàn lịch sử (QD-13)">
              Câu hỏi này đã được dùng trong{" "}
              <strong>{editingQuestion.usedInAttemptsCount} lượt làm bài</strong>.
              Khi lưu, hệ thống sẽ giữ nguyên bản cũ (`is_active = false`) và tạo
              một câu hỏi phiên bản mới nối `superseded_by_id`.
            </Alert>
          ) : null}

          <FormField label="Khối lớp" id="bank-grade" required>
            <Select
              id="bank-grade"
              value={formGradeId}
              onChange={(e) => {
                const nextGrade = e.target.value;
                setFormGradeId(nextGrade);
                const firstTopic = topics.find((t) => t.gradeId === nextGrade);
                setFormTopicId(firstTopic?.id ?? "");
              }}
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Chuyên đề" id="bank-topic" required>
            <Select
              id="bank-topic"
              value={formTopicId}
              onChange={(e) => setFormTopicId(e.target.value)}
            >
              {formTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Mức độ" id="bank-diff" required>
              <Select
                id="bank-diff"
                value={formDifficulty}
                onChange={(e) => {
                  const next = e.target.value as QuestionDifficulty;
                  setFormDifficulty(next);
                  if (next === "HIGH_APPLICATION") {
                    setFormAccessTier("PREMIUM");
                  }
                }}
              >
                {(
                  [
                    "RECOGNITION",
                    "UNDERSTANDING",
                    "APPLICATION",
                    "HIGH_APPLICATION",
                  ] as const
                ).map((d) => (
                  <option key={d} value={d}>
                    {DIFFICULTY_LABELS[d]}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Gói truy cập" id="bank-tier" required>
              <Select
                id="bank-tier"
                value={formAccessTier}
                disabled={formDifficulty === "HIGH_APPLICATION"}
                onChange={(e) => setFormAccessTier(e.target.value as AccessTier)}
              >
                <option value="FREE">FREE</option>
                <option value="PREMIUM">PREMIUM</option>
              </Select>
            </FormField>
          </div>

          <FormField label="Nội dung câu hỏi" id="bank-prompt" required>
            <Textarea
              id="bank-prompt"
              required
              minLength={10}
              rows={3}
              value={formPrompt}
              onChange={(e) => setFormPrompt(e.target.value)}
            />
          </FormField>

          <div className="space-y-2">
            <p className="text-xs font-bold text-[var(--text-ink)]">
              4 phương án A/B/C/D (chọn đúng 1 đáp án đúng)
            </p>
            {formOptions.map((opt, idx) => (
              <div
                key={opt.optionKey}
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] p-2"
              >
                <input
                  type="radio"
                  name="bank-correct-opt"
                  checked={opt.isCorrect}
                  aria-label={`Chọn ${opt.optionKey} là đáp án đúng`}
                  onChange={() =>
                    setFormOptions((prev) =>
                      prev.map((o, i) => ({ ...o, isCorrect: i === idx })),
                    )
                  }
                />
                <span className="w-5 text-xs font-extrabold">{opt.optionKey}</span>
                <Input
                  required
                  value={opt.contentText}
                  onChange={(e) =>
                    setFormOptions((prev) =>
                      prev.map((o, i) =>
                        i === idx ? { ...o, contentText: e.target.value } : o,
                      ),
                    )
                  }
                />
              </div>
            ))}
          </div>

          <FormField
            label="Lời giải thích chi tiết (sau khi nộp)"
            id="bank-explanation"
            required
          >
            <Textarea
              id="bank-explanation"
              required
              minLength={5}
              rows={3}
              value={formExplanation}
              onChange={(e) => setFormExplanation(e.target.value)}
            />
          </FormField>

          {/* Kiểm tra nhanh cân bằng phương trình Hóa học */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
            <p className="text-xs font-bold text-[var(--text-ink)]">
              Công cụ kiểm tra cân bằng phương trình Hóa học
            </p>
            <div className="flex gap-2">
              <Input
                placeholder="VD: Zn + 2HCl -> ZnCl2 + H2"
                value={equationInput}
                onChange={(e) => setEquationInput(e.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleCheckEquation}
              >
                Kiểm tra
              </Button>
            </div>
            {equationCheckMsg ? (
              <p
                className={
                  equationCheckMsg.balanced
                    ? "text-xs font-bold text-[#166534]"
                    : "text-xs font-bold text-[var(--state-danger)]"
                }
              >
                {equationCheckMsg.text}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDrawerOpen(false)}
            >
              Đóng
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? "Đang lưu..." : "Lưu câu hỏi"}
            </Button>
          </div>
        </form>
      </Drawer>
    </AdminShell>
  );
}

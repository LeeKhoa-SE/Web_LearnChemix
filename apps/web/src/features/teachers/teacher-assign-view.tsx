"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ClipboardPlus } from "lucide-react";
import type {
  AssignmentType,
  StudyGroupSummaryDto,
  TeacherAssignableTargetsDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from "@learnchemix/ui";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import {
  createTeacherAssignment,
  fetchTeacherAssignableTargets,
  fetchTeacherClasses,
} from "@/lib/api-client/groups-teachers";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

/**
 * W37 — Giáo viên Giao bài cho lớp (hỗ trợ 4 loại QUIZ, LESSON, GAME_LEVEL, EXPERIMENT + xáo trộn — QD-22).
 */
export function TeacherAssignView({ initialGroupId = "" }: { initialGroupId?: string }) {
  const router = useRouter();
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [classes, setClasses] = React.useState<StudyGroupSummaryDto[]>([]);
  const [targets, setTargets] =
    React.useState<TeacherAssignableTargetsDto | null>(null);

  const [groupId, setGroupId] = React.useState("");
  const [assignmentType, setAssignmentType] =
    React.useState<AssignmentType>("QUIZ");
  const [targetId, setTargetId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [maxAttempts, setMaxAttempts] = React.useState(1);
  const [dueLocal, setDueLocal] = React.useState("");
  const [shuffleQuestions, setShuffleQuestions] = React.useState(true);
  const [shuffleOptions, setShuffleOptions] = React.useState(true);
  const [showAnswersAfterDue, setShowAnswersAfterDue] = React.useState(true);

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [message, setMessage] = React.useState("");
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setMessage("Chỉ Giáo viên đã xác minh (VERIFIED) mới được giao bài.");
      setViewState("forbidden");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token ?? null;
    if (!token) {
      setMessage("Vui lòng đăng nhập tài khoản Giáo viên đã xác minh.");
      setViewState("forbidden");
      return;
    }
    setAccessToken(token);

    const meRes = await fetchCurrentUser(token);
    if (
      !meRes.ok ||
      !meRes.data.roles.includes("TEACHER") ||
      meRes.data.teacherProfile?.verificationStatus !== "VERIFIED"
    ) {
      setMessage(
        "Chỉ tài khoản Giáo viên đã được xác minh (VERIFIED) mới có quyền giao bài (QD-14).",
      );
      setViewState("forbidden");
      return;
    }

    const [clsRes, targetsRes] = await Promise.all([
      fetchTeacherClasses(token, { page: 1, limit: 50 }),
      fetchTeacherAssignableTargets(token),
    ]);

    if (!clsRes.ok || !targetsRes.ok) {
      setMessage(!clsRes.ok ? clsRes.message : targetsRes.ok ? "" : targetsRes.message);
      setViewState("error");
      return;
    }

    setClasses(clsRes.data);
    setTargets(targetsRes.data);
    const requested = clsRes.data.find((group) => group.id === initialGroupId);
    const onlyClass = !initialGroupId && clsRes.data.length === 1 ? clsRes.data[0] : null;
    setGroupId(requested?.id ?? onlyClass?.id ?? "");
    if (targetsRes.data.quizzes[0]) {
      setTargetId(targetsRes.data.quizzes[0].id);
      setTitle(targetsRes.data.quizzes[0].title);
    }
    setViewState("ready");
  }, [initialGroupId]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentTargetOptions = React.useMemo(() => {
    if (!targets) return [];
    if (assignmentType === "QUIZ") {
      return targets.quizzes.map((q) => ({
        id: q.id,
        label: `${q.title} (${q.gradeName} · ${q.questionCount} câu)`,
        rawTitle: q.title,
      }));
    }
    if (assignmentType === "LESSON") {
      return targets.lessons.map((l) => ({
        id: l.id,
        label: `${l.title} (${l.gradeName})`,
        rawTitle: l.title,
      }));
    }
    if (assignmentType === "GAME_LEVEL") {
      return targets.gameLevels.map((g) => ({
        id: g.id,
        label: `${g.title} (${g.gradeName})`,
        rawTitle: g.title,
      }));
    }
    return targets.experiments.map((e) => ({
      id: e.id,
      label: `${e.title} (${e.gradeName})`,
      rawTitle: e.title,
    }));
  }, [targets, assignmentType]);

  const handleTypeChange = (nextType: AssignmentType) => {
    setAssignmentType(nextType);
    if (!targets) return;
    const first =
      nextType === "QUIZ"
        ? targets.quizzes[0]
        : nextType === "LESSON"
          ? targets.lessons[0]
          : nextType === "GAME_LEVEL"
            ? targets.gameLevels[0]
            : targets.experiments[0];
    setTargetId(first?.id ?? "");
    if (first) setTitle(first.title);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !groupId || !targetId) return;
    setSubmitting(true);
    setSubmitError(null);
    const res = await createTeacherAssignment(accessToken, {
      groupId,
      assignmentType,
      targetId,
      title: title.trim(),
      instructions: instructions.trim() || null,
      maxAttempts,
      shuffleQuestions: assignmentType === "QUIZ" ? shuffleQuestions : false,
      shuffleOptions: assignmentType === "QUIZ" ? shuffleOptions : false,
      dueAt: dueLocal ? new Date(dueLocal).toISOString() : null,
      showAnswersAfterDue:
        assignmentType === "QUIZ" ? showAnswersAfterDue : false,
    });
    setSubmitting(false);

    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }

    router.push(`/teacher/classes/${groupId}`);
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải danh mục học liệu giao bài..." />;
  }
  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không có quyền giao bài"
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
  if (viewState === "error") {
    return (
      <ErrorState
        title="Không thể mở trang giao bài"
        description={message}
        onRetry={() => void loadData()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/teacher"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--brand-mint)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại Không gian Giáo viên
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-[var(--text-ink)] sm:text-3xl">
          Giao bài &amp; Bộ Quiz cho lớp
        </h1>
        <p className="mt-1 text-sm text-[var(--text-soft)]">
          Hỗ trợ giao đủ 4 loại học liệu đã xuất bản (Quiz, Bài học, Game mô phỏng,
          Thí nghiệm 2D) kèm xáo trộn và ẩn đáp án trước hạn nộp (QD-22).
        </p>
      </div>

      {classes.length === 0 ? (
        <Alert variant="warning" title="Bạn chưa tạo lớp học nào">
          Hãy tạo ít nhất một lớp học ở trang Không gian Giáo viên trước khi giao bài.
        </Alert>
      ) : null}

      {submitError ? <Alert variant="danger">{submitError}</Alert> : null}

      <form onSubmit={(e) => void handleSubmit(e)}>
        <Card>
          <CardHeader>
            <CardTitle>Thiết lập bài giao</CardTitle>
            <CardDescription>
              Học sinh trong lớp sẽ nhận bài ngay trên Dashboard và mục Nhóm học.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField label="Chọn lớp học" id="assign-group" required>
                <Select
                  id="assign-group"
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                >
                  <option value="" disabled>
                    {initialGroupId ? "Không tìm thấy lớp đã mở. Hãy chọn lớp" : "Chọn lớp nhận bài"}
                  </option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.codeBadge})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Loại học liệu giao bài" id="assign-type" required>
                <Select
                  id="assign-type"
                  value={assignmentType}
                  onChange={(e) =>
                    handleTypeChange(e.target.value as AssignmentType)
                  }
                >
                  <option value="QUIZ">Bộ Quiz trắc nghiệm</option>
                  <option value="LESSON">Bài học lý thuyết</option>
                  <option value="EXPERIMENT">Thí nghiệm tương tác 2D</option>
                  <option value="GAME_LEVEL">Trò chơi mô phỏng thí nghiệm</option>
                </Select>
              </FormField>
            </div>

            <FormField label="Chọn học liệu cụ thể" id="assign-target" required>
              <Select
                id="assign-target"
                value={targetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setTargetId(id);
                  const found = currentTargetOptions.find((o) => o.id === id);
                  if (found) setTitle(found.rawTitle);
                }}
              >
                {currentTargetOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Tiêu đề bài giao" id="assign-title" required>
              <Input
                id="assign-title"
                required
                minLength={3}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </FormField>

            <FormField label="Hướng dẫn của Giáo viên" id="assign-instructions">
              <Textarea
                id="assign-instructions"
                rows={2}
                placeholder="Lưu ý cho học sinh trước khi làm bài..."
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Số lần làm tối đa" id="assign-attempts" required>
                <Input
                  id="assign-attempts"
                  type="number"
                  min={1}
                  max={20}
                  value={maxAttempts}
                  onChange={(e) =>
                    setMaxAttempts(Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </FormField>

              <FormField label="Hạn nộp bài (tùy chọn)" id="assign-due">
                <Input
                  id="assign-due"
                  type="datetime-local"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                />
              </FormField>
            </div>

            {assignmentType === "QUIZ" ? (
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <p className="text-xs font-extrabold uppercase text-[var(--text-soft)]">
                  Tùy chọn chống gian lận Quiz (QD-22)
                </p>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--text-ink)]">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => setShuffleQuestions(e.target.checked)}
                  />
                  Xáo trộn thứ tự câu hỏi cho từng lượt làm
                </label>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--text-ink)]">
                  <input
                    type="checkbox"
                    checked={shuffleOptions}
                    onChange={(e) => setShuffleOptions(e.target.checked)}
                  />
                  Xáo trộn thứ tự phương án A/B/C/D
                </label>
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--text-ink)]">
                  <input
                    type="checkbox"
                    checked={showAnswersAfterDue}
                    onChange={(e) => setShowAnswersAfterDue(e.target.checked)}
                  />
                  Chỉ hiện đáp án chi tiết sau hạn nộp (trước hạn chỉ trả điểm)
                </label>
              </div>
            ) : null}

            <div className="flex justify-end gap-3 pt-2">
              <Link
                href="/teacher"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-bold text-[var(--text-ink)]"
              >
                Hủy
              </Link>
              <Button
                type="submit"
                variant="primary"
                disabled={submitting || !groupId || !targetId}
              >
                <ClipboardPlus className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Đang giao bài..." : "Giao bài ngay"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}

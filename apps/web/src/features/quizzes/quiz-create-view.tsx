"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Copy, Info, Lock, Plus, Save, Trash2 } from "lucide-react";
import type {
  GradeDto,
  QuestionDifficulty,
  QuizOptionKey,
  QuizQuotasDto,
  QuizVisibility,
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
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from "@learnchemix/ui";
import { fetchGrades } from "@/lib/api-client/auth";
import {
  cloneQuiz,
  createCustomQuiz,
  fetchQuizDetail,
  fetchQuizQuotas,
  updateCustomQuiz,
} from "@/lib/api-client/quizzes";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import { DIFFICULTY_LABELS } from "./quiz-labels";

interface DraftOption {
  optionKey: QuizOptionKey;
  contentText: string;
  isCorrect: boolean;
}

interface DraftQuestion {
  localId: string;
  customPrompt: string;
  customExplanation: string;
  difficulty: QuestionDifficulty;
  points: number;
  options: DraftOption[];
}

function makeEmptyQuestion(idx: number): DraftQuestion {
  return {
    localId: `q-${idx}-${Date.now()}`,
    customPrompt: "",
    customExplanation: "",
    difficulty: "UNDERSTANDING",
    points: 1,
    options: [
      { optionKey: "A", contentText: "", isCorrect: true },
      { optionKey: "B", contentText: "", isCorrect: false },
      { optionKey: "C", contentText: "", isCorrect: false },
      { optionKey: "D", contentText: "", isCorrect: false },
    ],
  };
}

/**
 * W33 — Tự Soạn Bộ Quiz Theo Ý Muốn (hỗ trợ tạo mới & sửa qua ?editId=).
 * - Khóa sửa trực tiếp khi đã phát sinh lượt làm bài + gợi ý Nhân bản (QD-13).
 * - Nhắc rõ chế độ PUBLIC cần kiểm duyệt (IN_REVIEW) và CUSTOM_USER nhận 0 XP (QD-19).
 */
export function QuizCreateView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("editId");

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [quotas, setQuotas] = React.useState<QuizQuotasDto | null>(null);

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [visibility, setVisibility] = React.useState<QuizVisibility>("PRIVATE");
  const [timeLimitMinutes, setTimeLimitMinutes] = React.useState<string>("15");
  const [questions, setQuestions] = React.useState<DraftQuestion[]>(() => [
    makeEmptyQuestion(1),
  ]);
  const [isLockedForEdit, setIsLockedForEdit] = React.useState(false);

  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const loadInitial = React.useCallback(async () => {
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

    const [gradesRes, quotasRes] = await Promise.all([
      fetchGrades(),
      fetchQuizQuotas(token),
    ]);

    if (!quotasRes.ok) {
      if (quotasRes.status === 401) {
        setViewState("unauthenticated");
        return;
      }
      setErrorMessage(quotasRes.message);
      setViewState("error");
      return;
    }

    if (gradesRes.ok) {
      setGrades(gradesRes.data);
      if (gradesRes.data[0] && !editId) {
        setGradeId(gradesRes.data[0].id);
      }
    }
    setQuotas(quotasRes.data);

    if (editId) {
      const detailRes = await fetchQuizDetail(token, editId);
      if (!detailRes.ok) {
        setErrorMessage(detailRes.message);
        setViewState("error");
        return;
      }
      const d = detailRes.data;
      setTitle(d.title);
      setDescription(d.description ?? "");
      setGradeId(d.gradeId);
      setVisibility(d.visibility);
      setTimeLimitMinutes(d.timeLimitMinutes ? String(d.timeLimitMinutes) : "");
      setIsLockedForEdit(d.isLockedForEdit || d.quizSource !== "CUSTOM_USER");
      if (d.editableQuestions && d.editableQuestions.length > 0) {
        setQuestions(
          d.editableQuestions.map((q) => ({
            localId: q.id,
            customPrompt: q.customPrompt,
            customExplanation: q.customExplanation ?? "",
            difficulty: q.difficulty,
            points: q.points,
            options: q.options.map((o) => ({
              optionKey: o.optionKey,
              contentText: o.contentText,
              isCorrect: o.isCorrect,
            })),
          })),
        );
      }
    }

    setViewState("ready");
  }, [editId]);

  React.useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const maxQuestions = quotas?.maxQuestionsPerCustomQuiz ?? 20;

  const updateQuestion = (
    idx: number,
    updater: (q: DraftQuestion) => DraftQuestion,
  ) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? updater(q) : q)));
  };

  const handleAddQuestion = () => {
    if (questions.length >= maxQuestions) return;
    setQuestions((prev) => [...prev, makeEmptyQuestion(prev.length + 1)]);
  };

  const handleRemoveQuestion = (idx: number) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCloneLocked = async () => {
    if (!accessToken || !editId) return;
    setSaving(true);
    setSubmitError(null);
    const res = await cloneQuiz(accessToken, editId);
    setSaving(false);
    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }
    router.push(`/quizzes/create?editId=${res.data.id}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !gradeId || isLockedForEdit) return;

    setSaving(true);
    setSubmitError(null);

    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      gradeId,
      topicIds: [] as string[],
      visibility,
      timeLimitMinutes: timeLimitMinutes ? Number(timeLimitMinutes) : null,
      questions: questions.map((q) => ({
        customPrompt: q.customPrompt.trim(),
        customExplanation: q.customExplanation.trim() || null,
        difficulty: q.difficulty,
        points: q.points,
        options: q.options.map((o) => ({
          optionKey: o.optionKey,
          contentText: o.contentText.trim(),
          isCorrect: o.isCorrect,
        })),
      })),
    };

    const res = editId
      ? await updateCustomQuiz(accessToken, editId, payload)
      : await createCustomQuiz(accessToken, payload);

    setSaving(false);
    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }

    router.push("/quizzes");
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải trình soạn Bộ Quiz..." />;
  }
  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để tự soạn Bộ Quiz"
        description="Vui lòng đăng nhập để soạn và quản lý các bộ câu hỏi Hóa học của riêng bạn."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập
          </Link>
        }
      />
    );
  }
  if (viewState === "error") {
    return (
      <ErrorState
        title="Không thể mở trang soạn Bộ Quiz"
        description={errorMessage}
        onRetry={() => void loadInitial()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/quizzes"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại Thư viện Quiz
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-[var(--text-ink)] sm:text-3xl">
          {editId ? "Chỉnh sửa Bộ Quiz Tự Soạn" : "Tự Soạn Bộ Quiz Theo Ý Muốn"}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-soft)]">
          Tự thiết kế bộ câu hỏi ôn tập cho cá nhân (tối đa {maxQuestions} câu/bộ).
          Dùng danh pháp IUPAC tiếng Anh chuẩn GDPT 2018 và 24,79 L/mol.
        </p>
      </div>

      <Alert variant="info" title="Lưu ý về XP & Kiểm duyệt (QD-19)">
        <span className="inline-flex items-center gap-1.5">
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          Bộ Quiz tự soạn nhận <strong>0 XP</strong> để đảm bảo công bằng bảng xếp hạng.
          Nếu chọn chế độ <strong>Công khai</strong>, bộ Quiz sẽ ở trạng thái chờ biên tập
          viên kiểm duyệt trước khi hiển thị công khai.
        </span>
      </Alert>

      {isLockedForEdit && editId ? (
        <Alert
          variant="warning"
          title="Bộ Quiz này đã bị khóa chỉnh sửa trực tiếp (QD-13)"
        >
          <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              Bộ Quiz đã phát sinh lượt làm bài nên hệ thống bảo toàn nguyên vẹn câu hỏi
              và đáp án. Bạn có thể nhân bản sang bộ Quiz mới để tiếp tục chỉnh sửa.
            </p>
            <Button
              type="button"
              variant="primary"
              disabled={saving}
              onClick={() => void handleCloneLocked()}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              Nhân bản sang bộ mới
            </Button>
          </div>
        </Alert>
      ) : null}

      {submitError ? <Alert variant="danger">{submitError}</Alert> : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Thông tin chung</CardTitle>
            <CardDescription>
              Đặt tên rõ ràng theo khối lớp và chủ đề ôn tập.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <FormField label="Tên bộ Quiz" id="custom-quiz-title" required>
                <Input
                  id="custom-quiz-title"
                  required
                  minLength={3}
                  maxLength={200}
                  disabled={isLockedForEdit}
                  placeholder="VD: Ôn kiểm tra 15 phút Oxide – Base Lớp 9"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </FormField>
            </div>

            <div className="md:col-span-2">
              <FormField label="Mô tả ngắn" id="custom-quiz-desc">
                <Textarea
                  id="custom-quiz-desc"
                  rows={2}
                  disabled={isLockedForEdit}
                  placeholder="Mục tiêu ôn tập của bộ câu hỏi..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </FormField>
            </div>

            <FormField label="Khối lớp" id="custom-quiz-grade" required>
              <Select
                id="custom-quiz-grade"
                disabled={isLockedForEdit}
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

            <FormField label="Chế độ hiển thị" id="custom-quiz-vis">
              <Select
                id="custom-quiz-vis"
                disabled={isLockedForEdit}
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as QuizVisibility)}
              >
                <option value="PRIVATE">Riêng tư (chỉ mình tôi, làm ngay)</option>
                <option value="PUBLIC">Công khai (gửi duyệt trước khi hiện)</option>
              </Select>
            </FormField>

            <FormField
              label="Thời gian làm bài (phút, để trống = tối đa 120 phút)"
              id="custom-quiz-time"
            >
              <Input
                id="custom-quiz-time"
                type="number"
                min={1}
                max={120}
                disabled={isLockedForEdit}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(e.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>

        {/* Danh sách câu hỏi */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-[var(--text-ink)]">
              Danh sách câu hỏi ({questions.length}/{maxQuestions})
            </h2>
            {!isLockedForEdit ? (
              <Button
                type="button"
                variant="secondary"
                disabled={questions.length >= maxQuestions}
                onClick={handleAddQuestion}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm câu hỏi
              </Button>
            ) : null}
          </div>

          {questions.map((q, qIdx) => (
            <Card key={q.localId}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2">
                  <Badge variant="periwinkle">Câu {qIdx + 1}</Badge>
                  {isLockedForEdit ? (
                    <Badge variant="sun">
                      <Lock className="mr-1 inline h-3 w-3" aria-hidden="true" />
                      Đã khóa
                    </Badge>
                  ) : null}
                </div>
                {!isLockedForEdit && questions.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveQuestion(qIdx)}
                    aria-label={`Xóa câu ${qIdx + 1}`}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--state-danger)]" aria-hidden="true" />
                    Xóa câu
                  </Button>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-4">
                <FormField
                  label="Nội dung câu hỏi"
                  id={`q-prompt-${qIdx}`}
                  required
                >
                  <Textarea
                    id={`q-prompt-${qIdx}`}
                    required
                    minLength={5}
                    rows={2}
                    disabled={isLockedForEdit}
                    placeholder="Nhập câu hỏi Hóa học..."
                    value={q.customPrompt}
                    onChange={(e) =>
                      updateQuestion(qIdx, (cur) => ({
                        ...cur,
                        customPrompt: e.target.value,
                      }))
                    }
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {q.options.map((opt, optIdx) => (
                    <div
                      key={opt.optionKey}
                      className={
                        opt.isCorrect
                          ? "rounded-xl border-2 border-[var(--brand-mint)] bg-[var(--tint-mint)]/50 p-3"
                          : "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                      }
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[var(--text-ink)]">
                          Phương án {opt.optionKey}
                        </span>
                        <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 text-xs font-bold text-[var(--text-ink)]">
                          <input
                            type="radio"
                            name={`correct-${q.localId}`}
                            checked={opt.isCorrect}
                            disabled={isLockedForEdit}
                            onChange={() =>
                              updateQuestion(qIdx, (cur) => ({
                                ...cur,
                                options: cur.options.map((o, i) => ({
                                  ...o,
                                  isCorrect: i === optIdx,
                                })),
                              }))
                            }
                          />
                          Đáp án đúng
                        </label>
                      </div>
                      <Input
                        required
                        disabled={isLockedForEdit}
                        aria-label={`Nội dung phương án ${opt.optionKey} câu ${qIdx + 1}`}
                        placeholder={`Nhập đáp án ${opt.optionKey}...`}
                        value={opt.contentText}
                        onChange={(e) =>
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            options: cur.options.map((o, i) =>
                              i === optIdx
                                ? { ...o, contentText: e.target.value }
                                : o,
                            ),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <FormField label="Mức độ" id={`q-diff-${qIdx}`}>
                    <Select
                      id={`q-diff-${qIdx}`}
                      disabled={isLockedForEdit}
                      value={q.difficulty}
                      onChange={(e) =>
                        updateQuestion(qIdx, (cur) => ({
                          ...cur,
                          difficulty: e.target.value as QuestionDifficulty,
                        }))
                      }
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

                  <div className="sm:col-span-2">
                    <FormField
                      label="Giải thích sau khi nộp (tùy chọn)"
                      id={`q-exp-${qIdx}`}
                    >
                      <Input
                        id={`q-exp-${qIdx}`}
                        disabled={isLockedForEdit}
                        placeholder="Giải thích ngắn gọn giúp bạn học nhớ lâu..."
                        value={q.customExplanation}
                        onChange={(e) =>
                          updateQuestion(qIdx, (cur) => ({
                            ...cur,
                            customExplanation: e.target.value,
                          }))
                        }
                      />
                    </FormField>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {!isLockedForEdit ? (
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Link
              href="/quizzes"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-bold text-[var(--text-ink)]"
            >
              Hủy bỏ
            </Link>
            <Button type="submit" variant="primary" disabled={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving
                ? "Đang lưu bộ Quiz..."
                : editId
                  ? "Lưu thay đổi"
                  : visibility === "PUBLIC"
                    ? "Gửi duyệt bộ Quiz công khai"
                    : "Lưu Bộ Quiz"}
            </Button>
          </div>
        ) : null}
      </form>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus, Save, Trash2 } from "lucide-react";
import type {
  AccessTier,
  AdminLessonDetailDto,
  CurrentUserDto,
  LessonResourceType,
  LessonStatus,
  ResourceAudience,
  TopicDto,
} from "@learnchemix/api-contracts";
import { checkChemicalEquation } from "@learnchemix/shared-validation";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChemFormula,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from "@learnchemix/ui";
import { AdminShell } from "@/components/layout";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import {
  addAdminLessonResource,
  createAdminLesson,
  deleteAdminLessonResource,
  fetchAdminLessonDetail,
  fetchAdminTopics,
  replaceAdminLessonSections,
  updateAdminLesson,
  updateAdminLessonStatus,
} from "@/lib/api-client/lessons";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

interface DraftSection {
  orderIndex: number;
  title: string;
  contentMarkdown: string;
  equation: string;
  equationLatex: string;
  quickTip: string;
}

export function AdminContentEditorPanel({ lessonId }: { lessonId?: string }) {
  const router = useRouter();
  const isNew = !lessonId;

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [topics, setTopics] = React.useState<TopicDto[]>([]);
  const [lesson, setLesson] = React.useState<AdminLessonDetailDto | null>(null);

  const [topicId, setTopicId] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [summary, setSummary] = React.useState("");
  const [objectivesText, setObjectivesText] = React.useState("");
  const [estimatedMinutes, setEstimatedMinutes] = React.useState(15);
  const [xpReward, setXpReward] = React.useState(30);

  const [sections, setSections] = React.useState<DraftSection[]>([
    {
      orderIndex: 1,
      title: "1. Kiến thức trọng tâm",
      contentMarkdown: "",
      equation: "2H2 + O2 -> 2H2O",
      equationLatex: "\\ce{2H2 + O2 ->[t^\\circ] 2H2O}",
      quickTip: "",
    },
  ]);

  // Add resource state
  const [resType, setResType] = React.useState<LessonResourceType>("PDF_DOCUMENT");
  const [resTier, setResTier] = React.useState<AccessTier>("FREE");
  const [resAudience, setResAudience] = React.useState<ResourceAudience>("ALL");
  const [resTitle, setResTitle] = React.useState("");
  const [resStorageKey, setResStorageKey] = React.useState("");
  const [resExternalUrl, setResExternalUrl] = React.useState("");

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger" | "warning";
    text: string;
  } | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setViewState("loading");
    if (!isSupabaseConfigured()) {
      setForbiddenReason(
        "Cần đăng nhập tài khoản SUPER_ADMIN hoặc CONTENT_EDITOR có 2FA.",
      );
      setViewState("forbidden");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setForbiddenReason("Bạn chưa đăng nhập tài khoản biên tập.");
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
    const canEdit =
      meRes.data.roles.includes("SUPER_ADMIN") ||
      meRes.data.roles.includes("CONTENT_EDITOR");
    if (!canEdit || !meRes.data.mfaVerified) {
      setForbiddenReason(
        "Chỉ SUPER_ADMIN hoặc CONTENT_EDITOR đã xác minh 2FA (AAL2) mới được tạo/sửa học liệu.",
      );
      setViewState("forbidden");
      return;
    }

    const topicsRes = await fetchAdminTopics(token);
    if (!topicsRes.ok) {
      setErrorMessage(topicsRes.message);
      setViewState("error");
      return;
    }
    setTopics(topicsRes.data);
    if (isNew && topicsRes.data[0]) {
      setTopicId(topicsRes.data[0].id);
    }

    if (lessonId) {
      const detailRes = await fetchAdminLessonDetail(token, lessonId);
      if (!detailRes.ok) {
        setErrorMessage(detailRes.message);
        setViewState("error");
        return;
      }
      const d = detailRes.data;
      setLesson(d);
      setTopicId(d.topic.id);
      setSlug(d.slug);
      setTitle(d.title);
      setSummary(d.summary);
      setObjectivesText(d.learningObjectives.join("\n"));
      setEstimatedMinutes(d.estimatedMinutes);
      setXpReward(d.xpReward);
      if (d.sections.length > 0) {
        setSections(
          d.sections.map((s) => ({
            orderIndex: s.orderIndex,
            title: s.title,
            contentMarkdown: s.contentMarkdown,
            equation: s.chemicalEquations[0]?.equation ?? "",
            equationLatex: s.chemicalEquations[0]?.latex ?? "",
            quickTip: s.quickTip ?? "",
          })),
        );
      }
    }

    setViewState("ready");
  }, [isNew, lessonId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setBusy("meta");
    setNotice(null);

    const learningObjectives = objectivesText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (isNew) {
      const res = await createAdminLesson(accessToken, {
        topicId,
        slug: slug.trim().toLowerCase(),
        title: title.trim(),
        summary: summary.trim(),
        learningObjectives,
        estimatedMinutes,
        xpReward,
      });
      setBusy(null);
      if (!res.ok) {
        setNotice({ variant: "danger", text: res.message });
        return;
      }
      router.push(`/admin/content/${res.data.id}`);
      return;
    }

    const res = await updateAdminLesson(accessToken, lessonId, {
      topicId,
      title: title.trim(),
      summary: summary.trim(),
      learningObjectives,
      estimatedMinutes,
      xpReward,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setLesson(res.data);
    setNotice({ variant: "success", text: "Đã lưu thông tin bài học." });
  };

  const handleSaveSections = async () => {
    if (!accessToken || !lessonId) return;
    setBusy("sections");
    setNotice(null);

    const payload = sections.map((s, idx) => ({
      orderIndex: idx + 1,
      title: s.title.trim(),
      contentMarkdown: s.contentMarkdown.trim(),
      chemicalEquations: s.equation.trim()
        ? [
            {
              equation: s.equation.trim(),
              ...(s.equationLatex.trim()
                ? { latex: s.equationLatex.trim() }
                : {}),
            },
          ]
        : [],
      quickTip: s.quickTip.trim() || null,
    }));

    const res = await replaceAdminLessonSections(accessToken, lessonId, {
      sections: payload,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({
        variant: "danger",
        text:
          res.details?.map((d) => d.issue).join(" | ") || res.message,
      });
      return;
    }
    setLesson(res.data);
    setNotice({ variant: "success", text: "Đã lưu toàn bộ mục nội dung." });
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !lessonId) return;
    setBusy("resource");
    setNotice(null);

    const res = await addAdminLessonResource(accessToken, lessonId, {
      resourceType: resType,
      accessTier: resTier,
      audience: resAudience,
      title: resTitle.trim(),
      storageKey:
        resType === "YOUTUBE_VIDEO" || resType === "EXTERNAL_LINK"
          ? null
          : resStorageKey.trim() || null,
      externalUrl:
        resType === "YOUTUBE_VIDEO" || resType === "EXTERNAL_LINK"
          ? resExternalUrl.trim() || null
          : null,
      sortOrder: (lesson?.resources.length ?? 0) + 1,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setResTitle("");
    setResStorageKey("");
    setResExternalUrl("");
    setNotice({ variant: "success", text: "Đã đính kèm tài liệu mới." });
    await load();
  };

  const handleDeleteResource = async (resourceId: string) => {
    if (!accessToken || !lessonId) return;
    setBusy(`del:${resourceId}`);
    await deleteAdminLessonResource(accessToken, lessonId, resourceId);
    setBusy(null);
    await load();
  };

  const handleChangeStatus = async (nextStatus: LessonStatus) => {
    if (!accessToken || !lessonId) return;
    setBusy(`status:${nextStatus}`);
    setNotice(null);
    const res = await updateAdminLessonStatus(accessToken, lessonId, {
      status: nextStatus,
      reason: `Chuyển trạng thái sang ${nextStatus} qua CMS`,
    });
    setBusy(null);
    if (!res.ok) {
      const detailMsg = res.details?.map((d) => d.issue).join(" · ");
      setNotice({
        variant: "danger",
        text: detailMsg ? `${res.message} (${detailMsg})` : res.message,
      });
      return;
    }
    setLesson(res.data);
    setNotice({
      variant: "success",
      text: `Đã chuyển trạng thái bài học sang ${nextStatus} (đồng bộ knowledge_chunks & audit log).`,
    });
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang tải trình biên tập học liệu CMS..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không có quyền biên tập học liệu"
        description={forbiddenReason}
        action={
          <Link
            href="/admin/content"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
          >
            Quay lại danh sách học liệu
          </Link>
        }
      />
    );
  }

  if (viewState === "error" || !currentUser) {
    return (
      <ErrorState
        title="Không thể mở trình biên tập"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const adminRole = currentUser.roles.includes("SUPER_ADMIN")
    ? "SUPER_ADMIN"
    : "CONTENT_EDITOR";

  return (
    <AdminShell
      role={adminRole}
      displayName={currentUser.displayName}
      title={isNew ? "Tạo bài học Hóa học mới" : `Biên tập: ${lesson?.title ?? ""}`}
      activeId="content"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/content"
            className="inline-flex min-h-[44px] items-center text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            ← Quay lại Quản lý học liệu
          </Link>

          {lesson ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="periwinkle">Trạng thái: {lesson.status}</Badge>
              {(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"] as const).map(
                (st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={st === "PUBLISHED" ? "primary" : "secondary"}
                    disabled={busy !== null || lesson.status === st}
                    onClick={() => void handleChangeStatus(st)}
                  >
                    {st}
                  </Button>
                ),
              )}
            </div>
          ) : null}
        </div>

        {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

        <Card>
          <CardHeader>
            <CardTitle>Thông tin cơ bản &amp; Mục tiêu học tập</CardTitle>
            <CardDescription>
              Dùng danh pháp Hóa học tiếng Anh chuẩn GDPT 2018 và 24,79 L/mol ở
              điều kiện chuẩn (25 °C, 1 bar).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveMeta} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField id="cms-topic" label="Chuyên đề" required>
                  <Select
                    id="cms-topic"
                    value={topicId}
                    onChange={(e) => setTopicId(e.target.value)}
                  >
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.gradeName} · {t.title}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField id="cms-slug" label="Đường dẫn (slug)" required>
                  <Input
                    id="cms-slug"
                    value={slug}
                    disabled={!isNew}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="vd: phan-ung-cua-oxygen-lop-8"
                  />
                </FormField>
              </div>

              <FormField id="cms-title" label="Tiêu đề bài học" required>
                <Input
                  id="cms-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </FormField>

              <FormField id="cms-summary" label="Tóm tắt bài học" required>
                <Textarea
                  id="cms-summary"
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                />
              </FormField>

              <FormField
                id="cms-objectives"
                label="Mục tiêu học tập (mỗi dòng 1 mục tiêu — bắt buộc trước khi Publish)"
              >
                <Textarea
                  id="cms-objectives"
                  rows={4}
                  value={objectivesText}
                  onChange={(e) => setObjectivesText(e.target.value)}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="cms-minutes" label="Thời lượng ước tính (phút)">
                  <Input
                    id="cms-minutes"
                    type="number"
                    min={1}
                    max={240}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  />
                </FormField>
                <FormField id="cms-xp" label="Điểm XP hoàn thành">
                  <Input
                    id="cms-xp"
                    type="number"
                    min={0}
                    max={500}
                    value={xpReward}
                    onChange={(e) => setXpReward(Number(e.target.value))}
                  />
                </FormField>
              </div>

              <Button type="submit" variant="primary" disabled={busy === "meta"}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {isNew ? "Tạo bài nháp (DRAFT)" : "Lưu thông tin bài học"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {!isNew ? (
          <>
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Các mục nội dung &amp; Kiểm tra cân bằng phương trình</CardTitle>
                  <CardDescription>
                    Hệ thống tự kiểm tra cân bằng nguyên tố &amp; điện tích trực tiếp
                    trước khi xuất bản.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setSections((prev) => [
                      ...prev,
                      {
                        orderIndex: prev.length + 1,
                        title: `${prev.length + 1}. Mục mới`,
                        contentMarkdown: "",
                        equation: "",
                        equationLatex: "",
                        quickTip: "",
                      },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Thêm mục
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                {sections.map((sec, idx) => {
                  const eqCheck = sec.equation.trim()
                    ? checkChemicalEquation(sec.equation)
                    : null;
                  return (
                    <div
                      key={idx}
                      className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="periwinkle">Mục {idx + 1}</Badge>
                        {sections.length > 1 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setSections((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Xóa mục
                          </Button>
                        ) : null}
                      </div>

                      <Input
                        aria-label={`Tiêu đề mục ${idx + 1}`}
                        value={sec.title}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Tiêu đề mục nội dung"
                      />
                      <Textarea
                        aria-label={`Nội dung Markdown mục ${idx + 1}`}
                        rows={4}
                        value={sec.contentMarkdown}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, contentMarkdown: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder="Nội dung Markdown bài học..."
                      />
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <Input
                          aria-label={`Phương trình hóa học mục ${idx + 1}`}
                          value={sec.equation}
                          onChange={(e) =>
                            setSections((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, equation: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="VD: 2H2 + O2 -> 2H2O"
                        />
                        <Input
                          aria-label={`Mẹo ghi nhớ mục ${idx + 1}`}
                          value={sec.quickTip}
                          onChange={(e) =>
                            setSections((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, quickTip: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Mẹo ghi nhớ ngắn (tùy chọn)"
                        />
                      </div>

                      {eqCheck ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                          <ChemFormula expression={sec.equation} />
                          <Badge variant={eqCheck.balanced ? "mint" : "danger"}>
                            {eqCheck.balanced ? (
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Cân bằng
                              </span>
                            ) : (
                              eqCheck.parseError ?? "Chưa cân bằng"
                            )}
                          </Badge>
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                <Button
                  type="button"
                  variant="primary"
                  disabled={busy === "sections"}
                  onClick={() => void handleSaveSections()}
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Lưu danh sách mục nội dung
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Tài liệu đính kèm &amp; Video YouTube</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {lesson?.resources.map((res) => (
                  <div
                    key={res.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-bold text-[var(--text-ink)]">
                        {res.title}
                      </p>
                      <p className="text-xs text-[var(--text-soft)]">
                        {res.resourceType} · {res.accessTier} · {res.audience}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy === `del:${res.id}`}
                      onClick={() => void handleDeleteResource(res.id)}
                    >
                      Gỡ
                    </Button>
                  </div>
                ))}

                <form
                  onSubmit={handleAddResource}
                  className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 md:grid-cols-2"
                >
                  <Select
                    aria-label="Loại tài liệu"
                    value={resType}
                    onChange={(e) =>
                      setResType(e.target.value as LessonResourceType)
                    }
                  >
                    <option value="PDF_DOCUMENT">PDF_DOCUMENT</option>
                    <option value="DOCX_WORKSHEET">DOCX_WORKSHEET</option>
                    <option value="LESSON_PLAN">LESSON_PLAN</option>
                    <option value="TEACHER_ANSWER_KEY">TEACHER_ANSWER_KEY</option>
                    <option value="YOUTUBE_VIDEO">YOUTUBE_VIDEO</option>
                    <option value="EXTERNAL_LINK">EXTERNAL_LINK</option>
                  </Select>

                  <Select
                    aria-label="Phân hạng Free/Premium"
                    value={resTier}
                    onChange={(e) => setResTier(e.target.value as AccessTier)}
                  >
                    <option value="FREE">FREE</option>
                    <option value="PREMIUM">PREMIUM</option>
                  </Select>

                  <Select
                    aria-label="Đối tượng"
                    value={resAudience}
                    onChange={(e) =>
                      setResAudience(e.target.value as ResourceAudience)
                    }
                  >
                    <option value="ALL">ALL (Tất cả)</option>
                    <option value="TEACHER_ONLY">TEACHER_ONLY (GV VERIFIED)</option>
                  </Select>

                  <Input
                    aria-label="Tiêu đề tài liệu"
                    placeholder="Tiêu đề tài liệu / video"
                    value={resTitle}
                    onChange={(e) => setResTitle(e.target.value)}
                  />

                  {resType === "YOUTUBE_VIDEO" || resType === "EXTERNAL_LINK" ? (
                    <Input
                      aria-label="Đường dẫn YouTube hoặc https"
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={resExternalUrl}
                      onChange={(e) => setResExternalUrl(e.target.value)}
                      className="md:col-span-2"
                    />
                  ) : (
                    <Input
                      aria-label="Object key trên bucket riêng tư"
                      placeholder="VD: demo/lop-8-bai-tap.pdf"
                      value={resStorageKey}
                      onChange={(e) => setResStorageKey(e.target.value)}
                      className="md:col-span-2"
                    />
                  )}

                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={busy === "resource"}
                    className="md:col-span-2"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Đính kèm tài liệu
                  </Button>
                </form>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}

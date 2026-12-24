"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FlaskConical,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Video,
} from "lucide-react";
import type {
  AdminExperimentDetailDto,
  CurrentUserDto,
  ExperimentMediaType,
  ExperimentMode,
  ExperimentStatus,
  TopicDto,
} from "@learnchemix/api-contracts";
import {
  VISUAL_STATE_KEYS,
  VISUAL_STATE_REGISTRY,
  checkChemicalEquation,
  type VisualStateKey,
} from "@learnchemix/shared-validation";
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
  Experiment2DCanvas,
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
  addAdminExperimentMedia,
  createAdminExperiment,
  deleteAdminExperimentMedia,
  fetchAdminExperimentDetail,
  replaceAdminExperimentSteps,
  updateAdminExperiment,
  updateAdminExperimentStatus,
} from "@/lib/api-client/experiments";
import { fetchAdminTopics } from "@/lib/api-client/lessons";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

interface DraftStep {
  stepOrder: number;
  title: string;
  instruction: string;
  phenomenonNote: string;
  visualStateKey: VisualStateKey;
}

const VALID_VISUAL_KEY_SET = new Set<string>(VISUAL_STATE_KEYS);

function toVisualStateKey(value: string): VisualStateKey {
  if (VALID_VISUAL_KEY_SET.has(value)) {
    return value as VisualStateKey;
  }
  return "IDLE_BEAKER";
}

export function AdminExperimentEditorPanel({
  experimentId,
}: {
  experimentId?: string;
}) {
  const router = useRouter();
  const isNew = !experimentId;

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [topics, setTopics] = React.useState<TopicDto[]>([]);
  const [experiment, setExperiment] =
    React.useState<AdminExperimentDetailDto | null>(null);

  const [topicId, setTopicId] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [chemicalEquation, setChemicalEquation] = React.useState(
    "Zn + 2HCl -> ZnCl2 + H2",
  );
  const [mode, setMode] = React.useState<ExperimentMode>("HYBRID");
  const [safetyWarning, setSafetyWarning] = React.useState(
    "Thực hiện trong phòng thí nghiệm có giáo viên giám sát, đeo kính bảo hộ và găng tay chống hóa chất.",
  );
  const [durationSeconds, setDurationSeconds] = React.useState(180);

  const [steps, setSteps] = React.useState<DraftStep[]>([
    {
      stepOrder: 1,
      title: "Bước 1: Chuẩn bị dụng cụ và hóa chất",
      instruction: "Cho mẫu chất rắn vào ống nghiệm sạch và khô.",
      phenomenonNote: "Chất rắn nằm gọn dưới đáy ống nghiệm, chưa có phản ứng.",
      visualStateKey: "IDLE_BEAKER",
    },
    {
      stepOrder: 2,
      title: "Bước 2: Tiến hành phản ứng và quan sát",
      instruction: "Nhỏ từ từ dung dịch acid loãng vào ống nghiệm.",
      phenomenonNote:
        "Xuất hiện bọt khí không màu thoát ra mạnh trên bề mặt chất rắn.",
      visualStateKey: "GAS_BUBBLES_H2",
    },
  ]);

  // Form thêm media YouTube
  const [mediaType, setMediaType] =
    React.useState<ExperimentMediaType>("YOUTUBE_EMBED");
  const [mediaTitle, setMediaTitle] = React.useState("");
  const [mediaUrl, setMediaUrl] = React.useState("");
  const [mediaChannel, setMediaChannel] = React.useState("");
  const [mediaDuration, setMediaDuration] = React.useState("120");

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
        "Chỉ SUPER_ADMIN hoặc CONTENT_EDITOR đã xác minh 2FA (AAL2) mới được tạo hoặc sửa thí nghiệm.",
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

    if (experimentId) {
      const detailRes = await fetchAdminExperimentDetail(token, experimentId);
      if (!detailRes.ok) {
        if (detailRes.status === 401 || detailRes.status === 403) {
          setForbiddenReason(detailRes.message);
          setViewState("forbidden");
          return;
        }
        setErrorMessage(detailRes.message);
        setViewState("error");
        return;
      }

      const data = detailRes.data;
      setExperiment(data);
      setTopicId(data.topic.id);
      setSlug(data.slug);
      setTitle(data.title);
      setDescription(data.description);
      setChemicalEquation(data.chemicalEquation);
      setMode(data.mode);
      setSafetyWarning(data.safetyWarning ?? "");
      setDurationSeconds(data.durationSeconds);
      setSteps(
        data.steps.length > 0
          ? data.steps.map((st) => ({
              stepOrder: st.stepOrder,
              title: st.title,
              instruction: st.instruction,
              phenomenonNote: st.phenomenonNote,
              visualStateKey: toVisualStateKey(st.visualStateKey),
            }))
          : [],
      );
    }

    setViewState("ready");
  }, [experimentId, isNew]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const selectedTopic = topics.find((t) => t.id === topicId) ?? null;
  const equationCheck = checkChemicalEquation(chemicalEquation);

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedTopic) {
      setNotice({
        variant: "danger",
        text: "Vui lòng chọn chuyên đề hợp lệ trước khi lưu.",
      });
      return;
    }

    setBusy("meta");
    setNotice(null);

    if (isNew) {
      const res = await createAdminExperiment(accessToken, {
        topicId: selectedTopic.id,
        gradeId: selectedTopic.gradeId,
        slug: slug.trim(),
        title: title.trim(),
        description: description.trim(),
        chemicalEquation: chemicalEquation.trim(),
        mode,
        safetyWarning: safetyWarning.trim() ? safetyWarning.trim() : null,
        durationSeconds,
      });
      setBusy(null);
      if (!res.ok) {
        setNotice({ variant: "danger", text: res.message });
        return;
      }
      setNotice({
        variant: "success",
        text: "Đã tạo thí nghiệm nháp (DRAFT). Đang mở trình biên tập bước 2D & YouTube...",
      });
      router.push(`/admin/content/experiments/${res.data.id}`);
      return;
    }

    const res = await updateAdminExperiment(accessToken, experimentId, {
      topicId: selectedTopic.id,
      gradeId: selectedTopic.gradeId,
      title: title.trim(),
      description: description.trim(),
      chemicalEquation: chemicalEquation.trim(),
      mode,
      safetyWarning: safetyWarning.trim() ? safetyWarning.trim() : null,
      durationSeconds,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setExperiment(res.data);
    setNotice({ variant: "success", text: "Đã lưu thông tin thí nghiệm." });
  };

  const handleSaveSteps = async () => {
    if (!accessToken || !experimentId) return;
    setBusy("steps");
    setNotice(null);

    const res = await replaceAdminExperimentSteps(accessToken, experimentId, {
      steps: steps.map((st, idx) => ({
        stepOrder: idx + 1,
        title: st.title.trim(),
        instruction: st.instruction.trim(),
        phenomenonNote: st.phenomenonNote.trim(),
        visualStateKey: st.visualStateKey,
      })),
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setExperiment(res.data);
    setNotice({
      variant: "success",
      text: `Đã lưu ${res.data.steps.length} bước mô phỏng 2D.`,
    });
  };

  const handleAddMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !experimentId) return;
    setBusy("media");
    setNotice(null);

    const parsedDuration = Number(mediaDuration);
    const res = await addAdminExperimentMedia(accessToken, experimentId, {
      mediaType,
      title: mediaTitle.trim(),
      url: mediaUrl.trim(),
      channelName: mediaChannel.trim() ? mediaChannel.trim() : null,
      durationSeconds:
        Number.isFinite(parsedDuration) && parsedDuration > 0
          ? Math.round(parsedDuration)
          : null,
      sortOrder: experiment?.media.length ?? 0,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    setMediaTitle("");
    setMediaUrl("");
    setMediaChannel("");
    await load();
    setNotice({
      variant: "success",
      text: "Đã gắn video/tư liệu vào thí nghiệm.",
    });
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!accessToken || !experimentId) return;
    setBusy(`del-${mediaId}`);
    setNotice(null);
    const res = await deleteAdminExperimentMedia(
      accessToken,
      experimentId,
      mediaId,
    );
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    await load();
    setNotice({ variant: "success", text: "Đã xóa tư liệu thí nghiệm." });
  };

  const handleStatusChange = async (nextStatus: ExperimentStatus) => {
    if (!accessToken || !experimentId) return;
    setBusy(`status-${nextStatus}`);
    setNotice(null);
    const res = await updateAdminExperimentStatus(accessToken, experimentId, {
      status: nextStatus,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({
        variant: "danger",
        text: `Chưa thể chuyển sang ${nextStatus}: ${res.message}`,
      });
      return;
    }
    setExperiment(res.data);
    setNotice({
      variant: "success",
      text: `Đã chuyển trạng thái thí nghiệm sang ${res.data.status}.`,
    });
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang mở trình biên tập thí nghiệm 2D..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không đủ quyền biên tập thí nghiệm"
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
        title="Không thể mở trình biên tập thí nghiệm"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const primaryRole = currentUser.roles.includes("SUPER_ADMIN")
    ? "SUPER_ADMIN"
    : "CONTENT_EDITOR";

  return (
    <AdminShell
      role={primaryRole}
      displayName={currentUser.displayName}
      title={isNew ? "Tạo thí nghiệm 2D mới" : `Biên tập: ${experiment?.title ?? ""}`}
      activeId="content"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/content"
            className="text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            ← Quay lại danh sách CMS
          </Link>
          {experiment ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="periwinkle">Trạng thái: {experiment.status}</Badge>
              {(["DRAFT", "IN_REVIEW", "PUBLISHED", "ARCHIVED"] as const).map(
                (st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={st === "PUBLISHED" ? "primary" : "secondary"}
                    disabled={busy !== null || experiment.status === st}
                    onClick={() => void handleStatusChange(st)}
                  >
                    {busy === `status-${st}` ? "Đang xử lý..." : `Chuyển ${st}`}
                  </Button>
                ),
              )}
            </div>
          ) : null}
        </div>

        {notice ? (
          <Alert
            variant={notice.variant}
            title={
              notice.variant === "success"
                ? "Thao tác thành công"
                : "Cổng kiểm duyệt báo lỗi"
            }
          >
            {notice.text}
          </Alert>
        ) : null}

        {/* 1. Metadata + Phương trình + Cảnh báo an toàn */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FlaskConical
                className="h-5 w-5 text-[var(--brand-periwinkle)]"
                aria-hidden="true"
              />
              1. Thông tin chung &amp; Cổng an toàn Hóa học
            </CardTitle>
            <CardDescription>
              Mọi thí nghiệm trước khi xuất bản bắt buộc có phương trình cân bằng
              và cảnh báo an toàn thí nghiệm tối thiểu 15 ký tự.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveMetadata} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField label="Chuyên đề & Khối lớp" id="exp-topic">
                  <Select
                    id="exp-topic"
                    value={topicId}
                    onChange={(e) => setTopicId(e.target.value)}
                    required
                  >
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.gradeName} — {t.title}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField
                  label="Slug URL (chữ thường, gạch ngang)"
                  id="exp-slug"
                >
                  <Input
                    id="exp-slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    disabled={!isNew}
                    placeholder="vd: zn-tac-dung-hcl-lop-8"
                    required
                  />
                </FormField>

                <FormField label="Tiêu đề thí nghiệm (GDPT 2018)" id="exp-title">
                  <Input
                    id="exp-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Zinc tác dụng với dung dịch hydrochloric acid"
                    required
                  />
                </FormField>

                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Chế độ hiển thị" id="exp-mode">
                    <Select
                      id="exp-mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as ExperimentMode)}
                    >
                      <option value="HYBRID">2D + YouTube (HYBRID)</option>
                      <option value="SIMULATION_2D">Chỉ mô phỏng 2D</option>
                      <option value="YOUTUBE_REAL">Chỉ video YouTube</option>
                    </Select>
                  </FormField>
                  <FormField label="Thời lượng (giây)" id="exp-duration">
                    <Input
                      id="exp-duration"
                      type="number"
                      min={10}
                      max={7200}
                      value={durationSeconds}
                      onChange={(e) =>
                        setDurationSeconds(Number(e.target.value) || 120)
                      }
                      required
                    />
                  </FormField>
                </div>
              </div>

              <FormField label="Mô tả thí nghiệm" id="exp-desc">
                <Textarea
                  id="exp-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <FormField
                  label="Phương trình Hóa học (kiểm tra bảo toàn nguyên tố tức thì)"
                  id="exp-equation"
                >
                  <Input
                    id="exp-equation"
                    value={chemicalEquation}
                    onChange={(e) => setChemicalEquation(e.target.value)}
                    placeholder="Zn + 2HCl -> ZnCl2 + H2"
                    required
                  />
                </FormField>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-soft)]">
                      Xem trước KaTeX &amp; Kiểm tra cân bằng
                    </span>
                    {equationCheck.balanced ? (
                      <Badge variant="mint">
                        <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        Cân bằng hợp lệ
                      </Badge>
                    ) : (
                      <Badge variant="danger">Chưa cân bằng</Badge>
                    )}
                  </div>
                  <div className="overflow-x-auto text-sm">
                    <ChemFormula expression={chemicalEquation} />
                  </div>
                  {!equationCheck.balanced ? (
                    <p className="mt-1 text-xs font-semibold text-rose-700">
                      {equationCheck.parseError ??
                        (equationCheck.imbalancedElements
                          ? `Lệch nguyên tố: ${Object.entries(
                              equationCheck.imbalancedElements,
                            )
                              .map(
                                ([el, cnt]) =>
                                  `${el} (trái ${cnt.left}, phải ${cnt.right})`,
                              )
                              .join("; ")}`
                          : "Phương trình chưa cân bằng điện tích hoặc nguyên tố.")}
                    </p>
                  ) : null}
                </div>
              </div>

              <FormField
                label="Cảnh báo an toàn thí nghiệm (bắt buộc ≥ 15 ký tự để Publish)"
                id="exp-safety"
              >
                <Textarea
                  id="exp-safety"
                  rows={2}
                  value={safetyWarning}
                  onChange={(e) => setSafetyWarning(e.target.value)}
                  placeholder="Ghi rõ nguy cơ hóa chất, đồ bảo hộ, không tự thực hiện tại nhà..."
                />
              </FormField>

              {safetyWarning.trim().length < 15 ? (
                <Alert variant="warning" title="Thiếu cảnh báo an toàn">
                  <ShieldAlert className="mr-1 inline h-4 w-4" aria-hidden="true" />
                  Bạn vẫn lưu được bản nháp (DRAFT), nhưng cổng xuất bản sẽ chặn
                  PUBLISH nếu thiếu cảnh báo an toàn đầy đủ.
                </Alert>
              ) : null}

              <Button type="submit" disabled={busy !== null}>
                <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {busy === "meta"
                  ? "Đang lưu..."
                  : isNew
                    ? "Tạo thí nghiệm nháp (DRAFT)"
                    : "Lưu thông tin thí nghiệm"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* 2. Biên tập các bước mô phỏng 2D kèm xem trước trực tiếp */}
        {!isNew ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>2. Các bước mô phỏng 2D (SVG có kiểm kiểu)</CardTitle>
                  <CardDescription>
                    Chọn trạng thái trực quan từ bảng ánh xạ chuẩn và xem trước ngay.
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setSteps((prev) => [
                      ...prev,
                      {
                        stepOrder: prev.length + 1,
                        title: `Bước ${prev.length + 1}: Quan sát hiện tượng`,
                        instruction: "Quan sát sự thay đổi trong bình phản ứng.",
                        phenomenonNote: "Ghi nhận hiện tượng màu sắc, khí hoặc kết tủa.",
                        visualStateKey: "CLEAR_SOLUTION",
                      },
                    ])
                  }
                >
                  <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
                  Thêm bước 2D
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {steps.map((st, idx) => (
                <div
                  key={`step-${idx}`}
                  className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 lg:grid-cols-12"
                >
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="periwinkle">Bước {idx + 1}</Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setSteps((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
                        Xóa bước
                      </Button>
                    </div>
                    <FormField
                      label="Tiêu đề bước"
                      id={`step-title-${idx}`}
                    >
                      <Input
                        id={`step-title-${idx}`}
                        value={st.title}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </FormField>
                    <FormField
                      label="Trạng thái trực quan 2D (visualStateKey)"
                      id={`step-visual-${idx}`}
                    >
                      <Select
                        id={`step-visual-${idx}`}
                        value={st.visualStateKey}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    visualStateKey: toVisualStateKey(
                                      e.target.value,
                                    ),
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        {VISUAL_STATE_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {key} — {VISUAL_STATE_REGISTRY[key].label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField
                      label="Thao tác hướng dẫn"
                      id={`step-instr-${idx}`}
                    >
                      <Textarea
                        id={`step-instr-${idx}`}
                        rows={2}
                        value={st.instruction}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, instruction: e.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </FormField>
                    <FormField
                      label="Hiện tượng quan sát được"
                      id={`step-phen-${idx}`}
                    >
                      <Textarea
                        id={`step-phen-${idx}`}
                        rows={2}
                        value={st.phenomenonNote}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, phenomenonNote: e.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </FormField>
                  </div>

                  <div className="lg:col-span-5">
                    <Experiment2DCanvas
                      visualStateKey={st.visualStateKey}
                      state={VISUAL_STATE_REGISTRY[st.visualStateKey]}
                      stepTitle={st.title}
                      phenomenonNote={st.phenomenonNote}
                    />
                  </div>
                </div>
              ))}

              <Button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSaveSteps()}
              >
                <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {busy === "steps"
                  ? "Đang lưu các bước..."
                  : "Lưu toàn bộ các bước 2D"}
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {/* 3. Tư liệu YouTube thí nghiệm thực tế */}
        {!isNew ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Video
                  className="h-5 w-5 text-[var(--brand-coral)]"
                  aria-hidden="true"
                />
                3. Video YouTube thí nghiệm thực tế
              </CardTitle>
              <CardDescription>
                Hệ thống kiểm tra và tách đúng mã video YouTube 11 ký tự hợp lệ,
                hiển thị qua miền riêng tư youtube-nocookie.com.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {experiment && experiment.media.length > 0 ? (
                <ul className="space-y-2">
                  {experiment.media.map((m) => (
                    <li
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-[var(--text-ink)]">
                          {m.title}
                        </p>
                        <p className="font-mono text-xs text-[var(--text-soft)]">
                          {m.mediaType} · {m.url}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy !== null}
                        onClick={() => void handleDeleteMedia(m.id)}
                      >
                        <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
                        Xóa
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[var(--text-soft)]">
                  Chưa có video YouTube nào được gắn.
                </p>
              )}

              <form
                onSubmit={handleAddMedia}
                className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-subtle)] p-4 md:grid-cols-2"
              >
                <FormField label="Loại tư liệu" id="media-type">
                  <Select
                    id="media-type"
                    value={mediaType}
                    onChange={(e) =>
                      setMediaType(e.target.value as ExperimentMediaType)
                    }
                  >
                    <option value="YOUTUBE_EMBED">YOUTUBE_EMBED</option>
                    <option value="THUMBNAIL">THUMBNAIL</option>
                  </Select>
                </FormField>
                <FormField label="Tiêu đề video" id="media-title">
                  <Input
                    id="media-title"
                    value={mediaTitle}
                    onChange={(e) => setMediaTitle(e.target.value)}
                    placeholder="VD: Thí nghiệm Zn + HCl thực tế"
                    required
                  />
                </FormField>
                <FormField label="Đường dẫn HTTPS / YouTube" id="media-url">
                  <Input
                    id="media-url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    required
                  />
                </FormField>
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Tên kênh (tuỳ chọn)" id="media-channel">
                    <Input
                      id="media-channel"
                      value={mediaChannel}
                      onChange={(e) => setMediaChannel(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Thời lượng (giây)" id="media-dur">
                    <Input
                      id="media-dur"
                      type="number"
                      min={1}
                      value={mediaDuration}
                      onChange={(e) => setMediaDuration(e.target.value)}
                    />
                  </FormField>
                </div>
                <div className="md:col-span-2">
                  <Button type="submit" variant="secondary" disabled={busy !== null}>
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {busy === "media" ? "Đang thêm..." : "Gắn video vào thí nghiệm"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AdminShell>
  );
}

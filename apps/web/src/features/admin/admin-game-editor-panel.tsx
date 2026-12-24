"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gamepad2, Lock, Plus, Save, Trash2 } from "lucide-react";
import type {
  AdminGameLevelDetailDto,
  AdminGameLevelListItemDto,
  CurrentUserDto,
  GameDifficulty,
  GameLevelStatus,
  GameStepType,
  TopicDto,
} from "@learnchemix/api-contracts";
import {
  VISUAL_STATE_KEYS,
  VISUAL_STATE_REGISTRY,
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
  createAdminGameLevel,
  fetchAdminGameLevelDetail,
  fetchAdminGameLevels,
  replaceAdminGameSteps,
  updateAdminGameLevel,
  updateAdminGameLevelStatus,
} from "@/lib/api-client/games";
import { fetchAdminTopics } from "@/lib/api-client/lessons";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

interface DraftOption {
  optionKey: string;
  label: string;
  chemicalFormula: string;
  targetZone: string;
  isCorrect: boolean;
  feedbackText: string;
}

interface DraftStep {
  stepType: GameStepType;
  title: string;
  instruction: string;
  hintText: string;
  stepXp: number;
  visualStateBefore: VisualStateKey;
  visualStateAfter: VisualStateKey;
  zonesText: string; // định dạng mỗi dòng: zone_id|Nhãn vùng
  promptText: string;
  explanationAfterAnswer: string;
  options: DraftOption[];
}

const VALID_VISUAL_KEYS = new Set<string>(VISUAL_STATE_KEYS);

function toVisualKey(v: unknown, fallback: VisualStateKey = "IDLE_BEAKER"): VisualStateKey {
  return typeof v === "string" && VALID_VISUAL_KEYS.has(v)
    ? (v as VisualStateKey)
    : fallback;
}

function parseZonesText(text: string): Array<{ id: string; label: string }> {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, ...rest] = line.split("|");
      return {
        id: (id ?? "").trim(),
        label: (rest.join("|") || id || "").trim(),
      };
    })
    .filter((z) => z.id.length >= 2 && z.label.length >= 2);
}

export function AdminGameEditorPanel({ levelId }: { levelId?: string }) {
  const router = useRouter();
  const isNew = !levelId;

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [topics, setTopics] = React.useState<TopicDto[]>([]);
  const [allLevels, setAllLevels] = React.useState<AdminGameLevelListItemDto[]>(
    [],
  );
  const [level, setLevel] = React.useState<AdminGameLevelDetailDto | null>(null);

  const [topicId, setTopicId] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [difficulty, setDifficulty] = React.useState<GameDifficulty>("EASY");
  const [unlockOrder, setUnlockOrder] = React.useState(1);
  const [prerequisiteLevelId, setPrerequisiteLevelId] = React.useState("");
  const [baseXp, setBaseXp] = React.useState(20);
  const [timeLimitSeconds, setTimeLimitSeconds] = React.useState(900);

  const [steps, setSteps] = React.useState<DraftStep[]>([]);

  const [viewState, setViewState] = React.useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [forbiddenReason, setForbiddenReason] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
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
        "Chỉ SUPER_ADMIN hoặc CONTENT_EDITOR đã xác minh 2FA (AAL2) mới được tạo/sửa kịch bản trò chơi.",
      );
      setViewState("forbidden");
      return;
    }

    const [topicsRes, levelsRes] = await Promise.all([
      fetchAdminTopics(token),
      fetchAdminGameLevels(token, { page: 1, limit: 50 }),
    ]);

    if (!topicsRes.ok) {
      setErrorMessage(topicsRes.message);
      setViewState("error");
      return;
    }
    setTopics(topicsRes.data);
    if (levelsRes.ok) {
      setAllLevels(levelsRes.data);
    }
    if (isNew && topicsRes.data[0]) {
      setTopicId(topicsRes.data[0].id);
    }

    if (levelId) {
      const detailRes = await fetchAdminGameLevelDetail(token, levelId);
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

      const d = detailRes.data;
      setLevel(d);
      setTopicId(d.topic.id);
      setSlug(d.slug);
      setTitle(d.title);
      setDescription(d.description);
      setDifficulty(d.difficulty);
      setUnlockOrder(d.unlockOrder);
      setPrerequisiteLevelId(d.prerequisiteLevelId ?? "");
      setBaseXp(d.baseXp);
      setTimeLimitSeconds(d.timeLimitSeconds ?? 900);
      setSteps(
        d.steps.map((st) => {
          const rawZones = Array.isArray(st.sceneConfig["zones"])
            ? (st.sceneConfig["zones"] as Array<{ id?: string; label?: string }>)
            : [];
          return {
            stepType: st.stepType,
            title: st.title,
            instruction: st.instruction,
            hintText: st.hintText ?? "",
            stepXp: st.stepXp,
            visualStateBefore: toVisualKey(st.sceneConfig["visualStateBefore"]),
            visualStateAfter: toVisualKey(st.sceneConfig["visualStateAfter"]),
            zonesText: rawZones
              .map((z) => `${z.id ?? ""}|${z.label ?? ""}`)
              .join("\n"),
            promptText: st.question?.promptText ?? "",
            explanationAfterAnswer: st.question?.explanationAfterAnswer ?? "",
            options:
              st.question?.options.map((o) => ({
                optionKey: o.optionKey,
                label: o.label,
                chemicalFormula: o.chemicalFormula ?? "",
                targetZone: o.targetZone ?? "",
                isCorrect: o.isCorrect,
                feedbackText: o.feedbackText ?? "",
              })) ?? [],
          };
        }),
      );
    }

    setViewState("ready");
  }, [levelId, isNew]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setBusy("meta");
    setNotice(null);

    if (isNew) {
      const res = await createAdminGameLevel(accessToken, {
        topicId,
        slug: slug.trim(),
        title: title.trim(),
        description: description.trim(),
        difficulty,
        unlockOrder,
        prerequisiteLevelId: prerequisiteLevelId || null,
        baseXp,
        timeLimitSeconds,
      });
      setBusy(null);
      if (!res.ok) {
        setNotice({ variant: "danger", text: res.message });
        return;
      }
      router.push(`/admin/games/${res.data.id}`);
      return;
    }

    const res = await updateAdminGameLevel(accessToken, levelId, {
      topicId,
      title: title.trim(),
      description: description.trim(),
      difficulty,
      unlockOrder,
      prerequisiteLevelId: prerequisiteLevelId || null,
      baseXp,
      timeLimitSeconds,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setLevel(res.data);
    setNotice({ variant: "success", text: "Đã lưu thông tin màn chơi." });
  };

  const handleSaveSteps = async () => {
    if (!accessToken || !levelId) return;
    setBusy("steps");
    setNotice(null);

    const payload = {
      steps: steps.map((st, idx) => {
        const zones = parseZonesText(st.zonesText);
        const isVideo = st.stepType === "VIDEO_INTRO";
        return {
          stepOrder: idx + 1,
          stepType: st.stepType,
          title: st.title.trim(),
          instruction: st.instruction.trim(),
          hintText: st.hintText.trim() ? st.hintText.trim() : null,
          sceneConfig: {
            visualStateBefore: st.visualStateBefore,
            visualStateAfter: st.visualStateAfter,
            ...(zones.length > 0 ? { zones } : {}),
          },
          stepXp: isVideo ? 0 : st.stepXp,
          question: isVideo
            ? null
            : {
                promptText: st.promptText.trim(),
                explanationAfterAnswer: st.explanationAfterAnswer.trim(),
                pointsXp: st.stepXp,
                options: st.options.map((opt, optIdx) => ({
                  optionKey: opt.optionKey.trim() || `OPT_${optIdx + 1}`,
                  label: opt.label.trim(),
                  chemicalFormula: opt.chemicalFormula.trim()
                    ? opt.chemicalFormula.trim()
                    : null,
                  targetZone: opt.targetZone.trim()
                    ? opt.targetZone.trim()
                    : null,
                  isCorrect: opt.isCorrect,
                  feedbackText: opt.feedbackText.trim()
                    ? opt.feedbackText.trim()
                    : null,
                  sortOrder: optIdx + 1,
                })),
              },
        };
      }),
    };

    const res = await replaceAdminGameSteps(accessToken, levelId, payload);
    setBusy(null);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setLevel(res.data);
    setNotice({
      variant: "success",
      text: `Đã lưu kịch bản ${res.data.steps.length} bước chơi.`,
    });
  };

  const handleStatusChange = async (status: GameLevelStatus) => {
    if (!accessToken || !levelId) return;
    setBusy(`st-${status}`);
    setNotice(null);
    const res = await updateAdminGameLevelStatus(accessToken, levelId, {
      status,
    });
    setBusy(null);
    if (!res.ok) {
      setNotice({
        variant: "danger",
        text: `Cổng xuất bản từ chối: ${res.message}`,
      });
      return;
    }
    setLevel(res.data);
    setNotice({
      variant: "success",
      text: `Đã chuyển màn chơi sang ${res.data.status}.`,
    });
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang mở trình biên tập màn chơi..." />;
  }

  if (viewState === "forbidden") {
    return (
      <ForbiddenState
        title="Không đủ quyền biên tập trò chơi"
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
        title="Không thể mở trình biên tập trò chơi"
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
      title={isNew ? "Tạo màn chơi mới" : `Biên tập màn: ${level?.title ?? ""}`}
      activeId="games"
      twoFactorEnabled={currentUser.mfaVerified}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/admin/games"
            className="text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            ← Quay lại danh sách trò chơi
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="danger">
              <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
              Khóa AI khi chơi: Bắt buộc 100% (QD-07)
            </Badge>
            {level ? (
              <>
                <Badge variant="periwinkle">Trạng thái: {level.status}</Badge>
                {(["DRAFT", "PUBLISHED", "ARCHIVED"] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={st === "PUBLISHED" ? "primary" : "secondary"}
                    disabled={busy !== null || level.status === st}
                    onClick={() => void handleStatusChange(st)}
                  >
                    {busy === `st-${st}` ? "Đang xử lý..." : `Chuyển ${st}`}
                  </Button>
                ))}
              </>
            ) : null}
          </div>
        </div>

        {notice ? (
          <Alert
            variant={notice.variant}
            title={notice.variant === "success" ? "Thành công" : "Có lỗi xảy ra"}
          >
            {notice.text}
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gamepad2
                className="h-5 w-5 text-[var(--brand-periwinkle)]"
                aria-hidden="true"
              />
              1. Thông tin chung &amp; Chuỗi mở khóa màn chơi
            </CardTitle>
            <CardDescription>
              Thiết lập chuyên đề, độ khó, màn điều kiện trước và giới hạn thời
              gian phiên chơi (tối đa 7200 giây — QD-06).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveMeta} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <FormField id="gl-topic" label="Chuyên đề & Khối lớp">
                  <Select
                    id="gl-topic"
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

                <FormField id="gl-slug" label="Slug URL màn chơi">
                  <Input
                    id="gl-slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    disabled={!isNew}
                    placeholder="vd: game-dieu-che-hydrogen-lop-8"
                    required
                  />
                </FormField>

                <FormField id="gl-title" label="Tiêu đề màn chơi">
                  <Input
                    id="gl-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </FormField>

                <FormField id="gl-prereq" label="Màn điều kiện mở khóa trước">
                  <Select
                    id="gl-prereq"
                    value={prerequisiteLevelId}
                    onChange={(e) => setPrerequisiteLevelId(e.target.value)}
                  >
                    <option value="">Không có (Tự mở sẵn)</option>
                    {allLevels
                      .filter((l) => l.id !== levelId)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          Màn #{l.unlockOrder} — {l.title}
                        </option>
                      ))}
                  </Select>
                </FormField>

                <div className="grid grid-cols-2 gap-3">
                  <FormField id="gl-diff" label="Độ khó">
                    <Select
                      id="gl-diff"
                      value={difficulty}
                      onChange={(e) =>
                        setDifficulty(e.target.value as GameDifficulty)
                      }
                    >
                      <option value="EASY">EASY</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HARD">HARD</option>
                    </Select>
                  </FormField>
                  <FormField id="gl-order" label="Thứ tự hiển thị">
                    <Input
                      id="gl-order"
                      type="number"
                      min={1}
                      value={unlockOrder}
                      onChange={(e) => setUnlockOrder(Number(e.target.value) || 1)}
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <FormField id="gl-xp" label="Base XP hoàn thành">
                    <Input
                      id="gl-xp"
                      type="number"
                      min={0}
                      max={500}
                      value={baseXp}
                      onChange={(e) => setBaseXp(Number(e.target.value) || 0)}
                    />
                  </FormField>
                  <FormField id="gl-time" label="Giới hạn thời gian (giây)">
                    <Input
                      id="gl-time"
                      type="number"
                      min={30}
                      max={7200}
                      value={timeLimitSeconds}
                      onChange={(e) =>
                        setTimeLimitSeconds(Number(e.target.value) || 900)
                      }
                    />
                  </FormField>
                </div>
              </div>

              <FormField id="gl-desc" label="Mô tả màn chơi">
                <Textarea
                  id="gl-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
              </FormField>

              <Button type="submit" disabled={busy !== null}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {busy === "meta"
                  ? "Đang lưu..."
                  : isNew
                    ? "Tạo màn chơi nháp (DRAFT)"
                    : "Lưu thông tin màn chơi"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {!isNew ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>2. Kịch bản bước chơi ({steps.length} bước)</CardTitle>
                  <CardDescription>
                    Cột đáp án đúng và targetZone chỉ lưu ở server, không gửi xuống
                    trình duyệt người chơi trước khi nộp.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setSteps((prev) => [
                      ...prev,
                      {
                        stepType: "MULTIPLE_CHOICE",
                        title: `Bước ${prev.length + 1}: Câu hỏi kiến thức`,
                        instruction: "Chọn đáp án chính xác nhất.",
                        hintText: "",
                        stepXp: 20,
                        visualStateBefore: "IDLE_BEAKER",
                        visualStateAfter: "IDLE_BEAKER",
                        zonesText: "",
                        promptText: "Nội dung câu hỏi...",
                        explanationAfterAnswer: "Giải thích hiện tượng...",
                        options: [
                          {
                            optionKey: "A",
                            label: "Phương án A",
                            chemicalFormula: "",
                            targetZone: "",
                            isCorrect: true,
                            feedbackText: "Chính xác!",
                          },
                          {
                            optionKey: "B",
                            label: "Phương án B",
                            chemicalFormula: "",
                            targetZone: "",
                            isCorrect: false,
                            feedbackText: "Chưa đúng.",
                          },
                        ],
                      },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Thêm bước
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {steps.map((st, idx) => (
                <div
                  key={`gstep-${idx}`}
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="periwinkle">Bước {idx + 1}</Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setSteps((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Xóa bước
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <FormField id={`st-type-${idx}`} label="Loại bước">
                      <Select
                        id={`st-type-${idx}`}
                        value={st.stepType}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    stepType: e.target.value as GameStepType,
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        <option value="VIDEO_INTRO">VIDEO_INTRO</option>
                        <option value="DRAG_DROP_APPARATUS">
                          DRAG_DROP_APPARATUS
                        </option>
                        <option value="DRAG_DROP_REAGENT">
                          DRAG_DROP_REAGENT
                        </option>
                        <option value="PREDICT_PHENOMENON">
                          PREDICT_PHENOMENON
                        </option>
                        <option value="MULTIPLE_CHOICE">MULTIPLE_CHOICE</option>
                      </Select>
                    </FormField>

                    <FormField id={`st-before-${idx}`} label="Trạng thái 2D trước">
                      <Select
                        id={`st-before-${idx}`}
                        value={st.visualStateBefore}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    visualStateBefore: toVisualKey(
                                      e.target.value,
                                    ),
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        {VISUAL_STATE_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k} — {VISUAL_STATE_REGISTRY[k].label}
                          </option>
                        ))}
                      </Select>
                    </FormField>

                    <FormField
                      id={`st-after-${idx}`}
                      label="Trạng thái 2D sau khi đúng"
                    >
                      <Select
                        id={`st-after-${idx}`}
                        value={st.visualStateAfter}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    visualStateAfter: toVisualKey(e.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        {VISUAL_STATE_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k} — {VISUAL_STATE_REGISTRY[k].label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <FormField
                      id={`st-title-${idx}`}
                      label="Tiêu đề bước"
                      className="md:col-span-2"
                    >
                      <Input
                        id={`st-title-${idx}`}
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
                    <FormField id={`st-xp-${idx}`} label="XP bước (lần 1)">
                      <Input
                        id={`st-xp-${idx}`}
                        type="number"
                        min={0}
                        max={200}
                        disabled={st.stepType === "VIDEO_INTRO"}
                        value={st.stepType === "VIDEO_INTRO" ? 0 : st.stepXp}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, stepXp: Number(e.target.value) || 0 }
                                : item,
                            ),
                          )
                        }
                      />
                    </FormField>
                  </div>

                  <FormField id={`st-instr-${idx}`} label="Hướng dẫn bước">
                    <Textarea
                      id={`st-instr-${idx}`}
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

                  {st.stepType === "DRAG_DROP_APPARATUS" ||
                  st.stepType === "DRAG_DROP_REAGENT" ? (
                    <FormField
                      id={`st-zones-${idx}`}
                      label="Danh sách vùng thả (mỗi dòng: ma_vung|Tên hiển thị)"
                    >
                      <Textarea
                        id={`st-zones-${idx}`}
                        rows={2}
                        value={st.zonesText}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, zonesText: e.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </FormField>
                  ) : null}

                  {st.stepType !== "VIDEO_INTRO" ? (
                    <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                      <FormField id={`st-prompt-${idx}`} label="Câu hỏi / Yêu cầu">
                        <Input
                          id={`st-prompt-${idx}`}
                          value={st.promptText}
                          onChange={(e) =>
                            setSteps((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, promptText: e.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </FormField>
                      <FormField
                        id={`st-expl-${idx}`}
                        label="Giải thích sau khi nộp đúng"
                      >
                        <Textarea
                          id={`st-expl-${idx}`}
                          rows={2}
                          value={st.explanationAfterAnswer}
                          onChange={(e) =>
                            setSteps((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      explanationAfterAnswer: e.target.value,
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                      </FormField>
                      <p className="text-xs font-bold text-[var(--text-soft)]">
                        Phương án ({st.options.length}) — chỉnh nhãn, vùng đích và
                        đánh dấu đáp án đúng:
                      </p>
                      {st.options.map((opt, optIdx) => (
                        <div
                          key={`opt-${idx}-${optIdx}`}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--border-subtle)] p-2.5 md:grid-cols-12"
                        >
                          <Input
                            aria-label="Mã phương án"
                            className="md:col-span-2"
                            value={opt.optionKey}
                            onChange={(e) =>
                              setSteps((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        options: item.options.map((o, oi) =>
                                          oi === optIdx
                                            ? { ...o, optionKey: e.target.value }
                                            : o,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                          />
                          <Input
                            aria-label="Nhãn hiển thị"
                            className="md:col-span-4"
                            value={opt.label}
                            onChange={(e) =>
                              setSteps((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        options: item.options.map((o, oi) =>
                                          oi === optIdx
                                            ? { ...o, label: e.target.value }
                                            : o,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                          />
                          <Input
                            aria-label="Vùng đích targetZone"
                            placeholder="targetZone (nếu kéo-thả)"
                            className="md:col-span-3"
                            value={opt.targetZone}
                            onChange={(e) =>
                              setSteps((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        options: item.options.map((o, oi) =>
                                          oi === optIdx
                                            ? { ...o, targetZone: e.target.value }
                                            : o,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                          />
                          <label className="flex min-h-[44px] items-center gap-2 text-xs font-bold md:col-span-3">
                            <input
                              type="checkbox"
                              checked={opt.isCorrect}
                              onChange={(e) =>
                                setSteps((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          options: item.options.map((o, oi) =>
                                            oi === optIdx
                                              ? {
                                                  ...o,
                                                  isCorrect: e.target.checked,
                                                }
                                              : o,
                                          ),
                                        }
                                      : item,
                                  ),
                                )
                              }
                            />
                            Đáp án đúng
                          </label>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}

              <Button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSaveSteps()}
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {busy === "steps"
                  ? "Đang lưu kịch bản..."
                  : "Lưu toàn bộ kịch bản bước chơi"}
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AdminShell>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, FlaskConical, PlayCircle, Search, ShieldAlert } from "lucide-react";
import type {
  ExperimentListItemDto,
  ExperimentMode,
  GradeCode,
  GradeDto,
} from "@learnchemix/api-contracts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChemFormula,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  Select,
} from "@learnchemix/ui";
import { DynamicSafeAdBanner } from "@/components/dynamic-safe-ad-banner";
import { fetchGrades } from "@/lib/api-client/auth";
import { fetchExperiments } from "@/lib/api-client/experiments";
import { fetchMyMonetization } from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

const MODE_LABELS: Record<ExperimentMode, string> = {
  SIMULATION_2D: "Mô phỏng 2D",
  YOUTUBE_REAL: "Video thực tế",
  HYBRID: "2D + Video thực tế",
};

export function ExperimentLibraryView() {
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [items, setItems] = React.useState<ExperimentListItemDto[]>([]);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);

  const [selectedGrade, setSelectedGrade] = React.useState<GradeCode | "">("");
  const [selectedMode, setSelectedMode] = React.useState<ExperimentMode | "">("");
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [adFree, setAdFree] = React.useState(false);

  React.useEffect(() => {
    void fetchGrades().then((res) => {
      if (res.ok) setGrades(res.data);
    });
  }, []);

  const load = React.useCallback(async () => {
    setState("loading");
    if (!isSupabaseConfigured()) {
      setState("unauthenticated");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setState("unauthenticated");
      return;
    }

    const [res, monRes] = await Promise.all([
      fetchExperiments(token, {
        page,
        limit: 12,
        gradeCode: selectedGrade || undefined,
        mode: selectedMode || undefined,
        search: appliedSearch || undefined,
      }),
      fetchMyMonetization(token),
    ]);

    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    if (monRes.ok) {
      setAdFree(monRes.data.adFree);
    }
    setItems(res.data);
    setTotalPages(res.meta.totalPages ?? 1);
    setState("ready");
  }, [page, selectedGrade, selectedMode, appliedSearch]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") {
    return <LoadingState title="Đang tải thư viện thí nghiệm Hóa học 2D..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để mở phòng thí nghiệm Hóa học 2D"
        description="Quan sát các phản ứng trực quan từng bước, hiện tượng màu sắc/kết tủa/khí và video thực tế an toàn cho học sinh lớp 8–12."
        action={
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link
              href="/login?next=/experiments"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Đăng nhập ngay
            </Link>
            <Link
              href="/register"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-ink)]"
            >
              Tạo tài khoản miễn phí
            </Link>
          </div>
        }
      />
    );
  }

  if (state === "error") {
    return (
      <ErrorState
        title="Không thể tải thư viện thí nghiệm"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const featuredExperiment = items[0] ?? null;

  return (
    <div className="space-y-6">
      <p className="text-xs font-semibold text-[var(--text-soft)]">
        <Link href="/dashboard" className="hover:text-[var(--brand-periwinkle)]">
          Trang chủ
        </Link>{" "}
        / <span className="font-bold text-[var(--text-ink)]">Thư viện thí nghiệm</span>
      </p>

      {/* Hero W04 nền tím #5148C9 chuẩn Figma (102:1734) */}
      <section className="rounded-[20px] bg-[var(--brand-periwinkle)] p-6 text-white shadow-[var(--shadow-card)] sm:p-7">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2.5">
            <span className="inline-flex w-fit items-center rounded-full bg-[var(--tint-mint)] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[#146C56]">
              Học qua quan sát · Video 2D &amp; YouTube thực tế
            </span>
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold sm:text-[30px]">
              Khám phá thí nghiệm Hóa học an toàn ngay trên web
            </h1>
            <p className="text-sm leading-relaxed text-white/85">
              Quan sát hiện tượng qua mô phỏng 2D tương tác từng bước hoặc xem
              video thí nghiệm thực tế trên YouTube có kiểm duyệt an toàn.
            </p>
          </div>
          {featuredExperiment ? (
            <Link
              href={`/experiments/${featuredExperiment.slug}`}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:opacity-95"
            >
              Xem thí nghiệm nổi bật →
            </Link>
          ) : null}
        </div>
      </section>

      {/* Thanh lọc pill chuẩn Figma W04 */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Lọc theo khối lớp và chế độ"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedGrade("");
                setSelectedMode("");
                setPage(1);
              }}
              className={
                selectedGrade === "" && selectedMode === ""
                  ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                  : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMode((m) =>
                  m === "SIMULATION_2D" ? "" : "SIMULATION_2D",
                );
                setPage(1);
              }}
              className={
                selectedMode === "SIMULATION_2D"
                  ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                  : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Mô phỏng 2D
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMode((m) =>
                  m === "YOUTUBE_REAL" ? "" : "YOUTUBE_REAL",
                );
                setPage(1);
              }}
              className={
                selectedMode === "YOUTUBE_REAL"
                  ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                  : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
              }
            >
              Video YouTube thực tế
            </button>
            {grades.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setSelectedGrade((cur) => (cur === g.code ? "" : g.code));
                  setPage(1);
                }}
                className={
                  selectedGrade === g.code
                    ? "min-h-[38px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-1.5 text-xs font-extrabold text-white"
                    : "min-h-[38px] cursor-pointer rounded-full bg-[var(--bg-canvas)] px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
                }
              >
                {g.name}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setAppliedSearch(searchInput.trim());
            }}
            className="flex w-full items-center gap-2 lg:w-auto"
          >
            <div className="relative flex-1 lg:w-[240px]">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-soft)]"
                aria-hidden="true"
              />
              <Input
                aria-label="Tìm thí nghiệm theo tên hoặc công thức"
                placeholder="Tìm thí nghiệm..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="rounded-full pl-10"
              />
            </div>
            <Select
              aria-label="Lọc theo chế độ thí nghiệm"
              value={selectedMode}
              onChange={(e) => {
                setSelectedMode(e.target.value as ExperimentMode | "");
                setPage(1);
              }}
              className="hidden"
            >
              <option value="">Tất cả chế độ</option>
              <option value="HYBRID">2D + Video thực tế</option>
              <option value="SIMULATION_2D">Chỉ mô phỏng 2D</option>
              <option value="YOUTUBE_REAL">Chỉ Video thực tế</option>
            </Select>
            <Button type="submit" variant="primary" size="sm">
              Tìm
            </Button>
          </form>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Chưa tìm thấy thí nghiệm phù hợp"
          description="Thử chọn khối lớp hoặc chế độ khác."
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSelectedGrade("");
                setSelectedMode("");
                setSearchInput("");
                setAppliedSearch("");
                setPage(1);
              }}
            >
              Xóa bộ lọc
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((exp, idx) => {
            const previewTint =
              exp.mode === "YOUTUBE_REAL"
                ? {
                    bg: "bg-[var(--tint-peach)]",
                    text: "text-[var(--brand-coral)]",
                  }
                : exp.mode === "HYBRID" || idx % 3 === 1
                  ? {
                      bg: "bg-[var(--tint-periwinkle)]",
                      text: "text-[var(--brand-periwinkle)]",
                    }
                  : {
                      bg: "bg-[var(--tint-mint)]",
                      text: "text-[var(--brand-mint)]",
                    };

            return (
              <Card
                key={exp.id}
                className="flex flex-col justify-between overflow-hidden transition-colors hover:border-[var(--brand-periwinkle)]/45"
              >
                <div className="p-4 pb-0">
                  <div
                    className={`flex h-[112px] flex-col justify-between rounded-2xl p-3.5 ${previewTint.bg}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide ${previewTint.text}`}
                      >
                        {MODE_LABELS[exp.mode]}
                      </span>
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-xs ${previewTint.text}`}
                        aria-hidden="true"
                      >
                        <PlayCircle className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="truncate rounded-lg bg-white/80 px-2.5 py-1 text-center">
                      <ChemFormula
                        expression={exp.chemicalEquation}
                        className="text-xs text-[var(--text-ink)]"
                      />
                    </div>
                  </div>
                </div>

                <CardHeader className="space-y-1.5 pb-2 pt-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CardTitle className="text-base leading-snug">
                      {exp.title}
                    </CardTitle>
                    {exp.view?.isCompleted ? (
                      <Badge variant="mint">Đã quan sát</Badge>
                    ) : null}
                  </div>
                  <CardDescription className="text-xs">
                    {exp.grade.name} · {exp.stepCount} bước 2D · ~
                    {Math.max(1, Math.round(exp.durationSeconds / 60))} phút
                  </CardDescription>
                </CardHeader>

                <CardContent className="pb-4 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-soft)]">
                      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {exp.hasYouTubeVideo ? "Có video thực tế" : "Mô phỏng 2D"}
                    </span>
                    <Link
                      href={`/experiments/${exp.slug}`}
                      className="inline-flex min-h-[36px] items-center text-xs font-extrabold text-[var(--brand-periwinkle)] hover:underline"
                    >
                      Mở thí nghiệm →
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Thanh cảnh báo an toàn chuẩn Figma W04 */}
      <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-warm)] bg-[var(--tint-butter)]/70 px-4 py-3 text-xs font-semibold text-[var(--text-ink)]">
        <ShieldAlert
          className="h-4 w-4 shrink-0 text-[#9A6300]"
          aria-hidden="true"
        />
        <span>
          Lưu ý an toàn: Nội dung mô phỏng 2D và video YouTube chỉ phục vụ mục
          đích học tập; tuyệt đối không tự ý pha trộn hóa chất ngoài đời thực
          khi không có giáo viên hướng dẫn.
        </span>
      </div>

      {totalPages > 1 ? (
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
      ) : null}

      {/* Đúng slot quảng cáo thứ 2 được phép trên thư viện thí nghiệm (QD-23); không đặt trong chi tiết W20 */}
      <DynamicSafeAdBanner
        slot="EXPERIMENT_LIBRARY_BOTTOM"
        isPremiumUser={adFree}
      />
    </div>
  );
}

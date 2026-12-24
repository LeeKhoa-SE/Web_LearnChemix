"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  FlaskConical,
  Gamepad2,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { PublicHighlightsDto } from "@learnchemix/api-contracts";
import { VISUAL_STATE_REGISTRY } from "@learnchemix/shared-validation";
import {
  Alert,
  Badge,
  Card,
  CardContent,
  EmptyState,
  Experiment2DCanvas,
  MoleculeGlyph,
  type MoleculeVariant,
} from "@learnchemix/ui";
import type { HealthCheckResult } from "@/lib/api-client/health";
import { useBrowserSession } from "@/lib/auth/use-browser-session";

export interface LandingViewProps {
  health: HealthCheckResult;
  highlights: PublicHighlightsDto | null;
  highlightsError?: string | null;
}

const CORE_FEATURES = [
  {
    icon: BookOpen,
    tint: "bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]",
    title: "Lý thuyết & Video YouTube",
    description:
      "Tài liệu tóm tắt chuẩn GDPT 2018 theo Lớp 8–12 kèm công thức KaTeX và bài giảng YouTube chọn lọc.",
    href: "/lessons",
  },
  {
    icon: FlaskConical,
    tint: "bg-[var(--tint-mint)] text-[var(--brand-mint)]",
    title: "Thí nghiệm 2D & Thực tế",
    description:
      "Quan sát hiện tượng đổi màu, kết tủa, sủi bọt khí qua mô phỏng 2D an toàn kèm cảnh báo phòng thí nghiệm.",
    href: "/experiments",
  },
  {
    icon: Gamepad2,
    tint: "bg-[var(--tint-peach)] text-[var(--brand-coral)]",
    title: "Trò chơi mô phỏng & Xếp hạng",
    description:
      "Kéo-thả hoặc chạm-chọn hóa chất từng bước, máy chủ chấm điểm công bằng, tích lũy XP và đua top tuần.",
    href: "/games",
  },
  {
    icon: Sparkles,
    tint: "bg-[var(--tint-butter)] text-[#9A6300]",
    title: "Trợ lý Hóa học AI an toàn",
    description:
      "Trích nguồn từ học liệu đã kiểm duyệt (RAG), bộ lọc an toàn học sinh và tự động khóa trong giờ chơi.",
    href: "/ai-tutor",
  },
] as const;

/**
 * W00 — Trang chủ Website (Landing Page) đồng bộ Figma 100:648.
 * - Không bịa số liệu: toàn bộ số lượng bài học/thí nghiệm/trò chơi & chuyên đề lấy trực tiếp từ DB qua /api/public/highlights.
 * - 0 quảng cáo trên Landing Page (QD-23).
 */
export function LandingView({
  health,
  highlights,
  highlightsError,
}: LandingViewProps) {
  const { ready: sessionReady, accessToken } = useBrowserSession();
  const signedIn = sessionReady && Boolean(accessToken);

  const grades = React.useMemo(() => highlights?.grades ?? [], [highlights]);
  const defaultGradeId = React.useMemo(() => {
    const firstWithTopics = grades.find((g) => g.topics.length > 0);
    return firstWithTopics?.id ?? grades[0]?.id ?? "";
  }, [grades]);

  const [selectedGradeId, setSelectedGradeId] =
    React.useState<string>(defaultGradeId);

  React.useEffect(() => {
    if (!selectedGradeId && defaultGradeId) {
      setSelectedGradeId(defaultGradeId);
    }
  }, [defaultGradeId, selectedGradeId]);

  const activeGrade =
    grades.find((g) => g.id === selectedGradeId) ?? grades[0] ?? null;

  const totalPublishedItems = highlights
    ? highlights.counts.publishedLessons +
      highlights.counts.publishedExperiments +
      highlights.counts.publishedGameLevels
    : null;

  return (
    <div className="space-y-14 pb-16">
      {/* Hero W00 */}
      <section className="bg-[var(--brand-periwinkle)] px-4 py-12 text-white sm:px-6 lg:px-8 lg:py-16">
        <div className="mx-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <Badge variant="sun" className="w-fit">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              DÀNH CHO HỌC SINH THCS &amp; THPT (LỚP 8–12)
            </Badge>

            <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-[42px]">
              Khám phá Hóa học theo cách thật vui trên trình duyệt!
            </h1>

            <p className="text-sm leading-relaxed text-white/85 sm:text-base">
              Xem lý thuyết chuẩn Chương trình GDPT 2018 kèm video YouTube chọn
              lọc, quan sát thí nghiệm 2D tương tác an toàn, chơi trò chơi
              kéo-thả mô phỏng, tích lũy XP và hỏi Trợ lý Hóa học AI mọi lúc.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {signedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition-opacity hover:opacity-95"
                  >
                    Vào Tổng quan học tập
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/lessons"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[var(--brand-periwinkle)] shadow-sm transition-opacity hover:opacity-95"
                  >
                    Mở Thư viện bài học
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition-opacity hover:opacity-95"
                  >
                    Bắt đầu học miễn phí
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/experiments"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[var(--brand-periwinkle)] shadow-sm transition-opacity hover:opacity-95"
                  >
                    Xem thí nghiệm mẫu 2D
                  </Link>
                </>
              )}
            </div>

            {/* 3 chỉ số thật từ DB (không bịa số liệu) */}
            <dl className="grid grid-cols-3 gap-4 border-t border-white/15 pt-5">
              <div>
                <dt className="text-xs font-semibold text-white/75">
                  Khối lớp GDPT 2018
                </dt>
                <dd className="mt-0.5 text-2xl font-extrabold">
                  {highlights ? `${highlights.counts.gradesCovered} khối` : "8–12"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-white/75">
                  Học liệu đã xuất bản
                </dt>
                <dd className="mt-0.5 text-2xl font-extrabold">
                  {totalPublishedItems !== null
                    ? `${totalPublishedItems} nội dung`
                    : "Đang cập nhật"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-white/75">
                  Tài khoản cơ bản
                </dt>
                <dd className="mt-0.5 text-2xl font-extrabold">100% Miễn phí</dd>
              </div>
            </dl>
          </div>

          {/* Cột phải: Khung mô phỏng thí nghiệm 2D thật */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl bg-[var(--bg-surface)] p-4 text-[var(--text-ink)] shadow-xl sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <Badge variant="mint">MÔ PHỎNG THÍ NGHIỆM 2D · LỚP 8–12</Badge>
                <span className="font-mono text-xs font-bold text-[var(--brand-periwinkle)]">
                  Zn + 2HCl → ZnCl₂ + H₂↑
                </span>
              </div>

              <Experiment2DCanvas
                visualStateKey="GAS_BUBBLES_H2"
                state={VISUAL_STATE_REGISTRY.GAS_BUBBLES_H2}
                stepTitle="Thả viên zinc vào dung dịch hydrochloric acid loãng"
                phenomenonNote="Viên zinc tan dần và xuất hiện bọt khí hydrogen không màu thoát ra."
                isPlaying
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-canvas)] px-3.5 py-2.5">
                <p className="text-xs font-bold text-[var(--text-ink)]">
                  Thực hành kéo-thả từng bước an toàn ngay trên trình duyệt
                </p>
                <Link
                  href="/games"
                  className="inline-flex min-h-[36px] items-center rounded-lg bg-[var(--tint-peach)] px-3 py-1 text-xs font-extrabold text-[var(--brand-coral)] hover:opacity-90"
                >
                  Tương tác ngay →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trạng thái kết nối hệ thống thật (/api/health) */}
      <div className="mx-auto w-full max-w-[1200px] space-y-14 px-4 sm:px-6 lg:px-8">
        {!health.ok ? (
          <Alert variant="warning" title="Trạng thái kết nối máy chủ API: Chưa kết nối">
            {health.message}
          </Alert>
        ) : null}

        {/* Mục Tính năng chính */}
        <section aria-labelledby="features-heading" className="space-y-6">
          <div className="mx-auto max-w-[680px] text-center">
            <Badge variant="periwinkle">TÍNH NĂNG CHÍNH</Badge>
            <h2
              id="features-heading"
              className="mt-3 text-2xl font-extrabold text-[var(--text-ink)] sm:text-3xl"
            >
              Mọi thứ bạn cần để học giỏi Hóa học trong một website
            </h2>
            <p className="mt-2 text-sm text-[var(--text-soft)]">
              Thiết kế tối ưu từ màn hình điện thoại 360px đến máy tính 1440px:
              bài giảng rõ ràng, thí nghiệm trực quan và luyện tập có phản hồi
              tức thì.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CORE_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <Link key={feat.title} href={feat.href} className="group block">
                  <Card className="h-full transition-colors group-hover:border-[var(--brand-periwinkle)]/50">
                    <CardContent className="space-y-3 pt-6">
                      <span
                        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ${feat.tint}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <h3 className="text-base font-extrabold text-[var(--text-ink)]">
                        {feat.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[var(--text-soft)]">
                        {feat.description}
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Mục Lộ trình Hóa học THCS & THPT (dữ liệu thật từ /api/public/highlights) */}
        <section aria-labelledby="roadmap-heading" className="space-y-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2
                id="roadmap-heading"
                className="text-2xl font-extrabold text-[var(--text-ink)]"
              >
                Lộ trình Hóa học THCS &amp; THPT
              </h2>
              <p className="mt-1 text-sm text-[var(--text-soft)]">
                Chọn nhanh khối lớp để xem các chuyên đề, bài học lý thuyết, thí
                nghiệm 2D và trò chơi mô phỏng đã xuất bản.
              </p>
            </div>

            {grades.length > 0 ? (
              <div
                role="tablist"
                aria-label="Chọn khối lớp Hóa học"
                className="flex flex-wrap gap-1.5"
              >
                {grades.map((grade) => {
                  const selected = grade.id === activeGrade?.id;
                  return (
                    <button
                      key={grade.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setSelectedGradeId(grade.id)}
                      className={
                        selected
                          ? "min-h-[44px] cursor-pointer rounded-full bg-[var(--brand-periwinkle)] px-4 py-2 text-xs font-extrabold text-white shadow-xs"
                          : "min-h-[44px] cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
                      }
                    >
                      {grade.name}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {highlightsError ? (
            <Alert variant="warning" title="Không thể tải danh sách chuyên đề">
              {highlightsError}
            </Alert>
          ) : !activeGrade || activeGrade.topics.length === 0 ? (
            <EmptyState
              title={
                activeGrade
                  ? `Chuyên đề ${activeGrade.name} đang được biên soạn`
                  : "Chưa có chuyên đề nào được xuất bản"
              }
              description="Đội ngũ giáo viên Hóa học đang kiểm duyệt bài học và thí nghiệm 2D cho khối lớp này. Bạn có thể chuyển sang khối lớp khác để trải nghiệm ngay."
              action={
                <Link
                  href="/lessons"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
                >
                  Mở Thư viện bài học →
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {activeGrade.topics.map((topic, idx) => {
                const variants: readonly MoleculeVariant[] = [
                  "h2o",
                  "nacl",
                  "co2",
                  "nh3",
                ];
                const glyphVariant = variants[idx % variants.length] ?? "h2o";
                return (
                  <Card key={topic.id} className="flex flex-col justify-between">
                    <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-6">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge
                            variant={
                              idx % 3 === 1
                                ? "mint"
                                : idx % 3 === 2
                                  ? "coral"
                                  : "periwinkle"
                            }
                          >
                            {topic.gradeName}
                          </Badge>
                          <MoleculeGlyph variant={glyphVariant} />
                        </div>
                        <h3 className="text-lg font-extrabold text-[var(--text-ink)]">
                          {topic.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-[var(--text-soft)]">
                          {topic.description ??
                            "Chuyên đề trọng tâm theo Chương trình Hóa học GDPT 2018."}
                        </p>
                        <p className="text-xs font-bold text-[var(--text-soft)]">
                          {topic.publishedLessonCount} bài học ·{" "}
                          {topic.publishedExperimentCount} thí nghiệm 2D ·{" "}
                          {topic.publishedGameLevelCount} màn trò chơi
                        </p>
                      </div>
                      <Link
                        href="/lessons"
                        className="inline-flex min-h-[44px] w-fit items-center gap-1.5 text-sm font-extrabold text-[var(--brand-periwinkle)] hover:underline"
                      >
                        Khám phá chuyên đề
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* CTA cuối trang nền xanh bạc hà giống Figma W00 */}
        <section
          aria-label="Kêu gọi đăng ký tài khoản học sinh"
          className="rounded-3xl border border-[var(--brand-mint)]/30 bg-[var(--tint-mint)]/75 p-6 shadow-[var(--shadow-card)] sm:p-8"
        >
          <div className="flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-extrabold text-[var(--text-ink)]">
                Sẵn sàng chinh phục môn Hóa học ngay hôm nay?
              </h2>
              <p className="text-sm text-[var(--text-soft)]">
                Môi trường an toàn cho học sinh, bảo vệ quyền riêng tư, không
                quảng cáo trong giờ học/chơi và lưu tiến độ học hoàn toàn miễn
                phí.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {signedIn ? (
                <>
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:opacity-95"
                  >
                    Vào Tổng quan học tập
                  </Link>
                  <Link
                    href="/account"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                  >
                    Quản lý tài khoản
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-coral)] px-5 py-2.5 text-sm font-extrabold text-white shadow-xs hover:opacity-95"
                  >
                    Tạo tài khoản học sinh
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                  >
                    Đăng nhập
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[var(--brand-mint)]/25 pt-4 text-xs font-semibold text-[var(--text-soft)]">
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-[var(--brand-periwinkle)]" aria-hidden="true" />
              Sổ cái XP công bằng &amp; Bảng xếp hạng ẩn danh
            </span>
            <Link
              href="/privacy"
              className="font-bold text-[var(--brand-periwinkle)] hover:underline"
            >
              Đọc Chính sách an toàn học sinh →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

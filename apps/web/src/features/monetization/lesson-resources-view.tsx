"use client";

import * as React from "react";
import Link from "next/link";
import {
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Lock,
  Search,
} from "lucide-react";
import type {
  AccessTier,
  CurrentUserDto,
  GradeDto,
  LessonResourceCatalogItemDto,
  ResourceAudience,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  ForbiddenState,
  Input,
  LoadingState,
  Select,
} from "@learnchemix/ui";
import { fetchCurrentUser, fetchGrades } from "@/lib/api-client/auth";
import {
  fetchLessonResourcesCatalog,
  requestResourceSignedDownloadUrl,
} from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function LessonResourcesView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<CurrentUserDto | null>(null);
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [items, setItems] = React.useState<LessonResourceCatalogItemDto[]>([]);

  const [selectedGradeId, setSelectedGradeId] = React.useState("");
  const [selectedTier, setSelectedTier] = React.useState<AccessTier | "">("");
  const [selectedAudience, setSelectedAudience] = React.useState<
    ResourceAudience | ""
  >("");
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);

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

    setAccessToken(token);
    const [gradesRes, meRes, listRes] = await Promise.all([
      fetchGrades(),
      fetchCurrentUser(token),
      fetchLessonResourcesCatalog(token, {
        page: 1,
        limit: 30,
        gradeId: selectedGradeId || undefined,
        accessTier: selectedTier || undefined,
        audience: selectedAudience || undefined,
        search: appliedSearch || undefined,
      }),
    ]);

    if (gradesRes.ok) setGrades(gradesRes.data);
    if (meRes.ok) setUser(meRes.data);

    if (!listRes.ok) {
      if (listRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(listRes.message);
      setState("error");
      return;
    }

    setItems(listRes.data);
    setState("ready");
  }, [selectedGradeId, selectedTier, selectedAudience, appliedSearch]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const isVerifiedTeacher = Boolean(
    user?.roles.includes("TEACHER") &&
      user.teacherProfile?.verificationStatus === "VERIFIED",
  );

  const handleDownload = async (resourceId: string) => {
    if (!accessToken) return;
    setDownloadingId(resourceId);
    setDownloadNotice(null);

    const res = await requestResourceSignedDownloadUrl(accessToken, resourceId);
    setDownloadingId(null);

    if (!res.ok) {
      setDownloadNotice({ variant: "danger", text: res.message });
      return;
    }

    setDownloadNotice({
      variant: "success",
      text: `Đã tạo liên kết tải ngắn hạn (${Math.round(res.data.expiresInSeconds / 60)} phút) cho "${res.data.title}".`,
    });
    window.open(res.data.url, "_blank", "noopener,noreferrer");
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải kho tài liệu Hóa học Free & Premium..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để mở Kho tài liệu Hóa học"
        description="Tải phiếu tóm tắt bài học, sổ tay bài tập nâng cao và tài nguyên giáo án (dành cho Giáo viên đã xác minh) qua liên kết ký bảo mật ngắn hạn."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập ngay
          </Link>
        }
      />
    );
  }

  if (state === "error") {
    return (
      <ErrorState
        title="Không thể tải kho tài liệu"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="periwinkle">Kho học liệu PDF &amp; Phiếu bài tập</Badge>
            <h1 className="mt-2 text-2xl font-extrabold text-[var(--text-ink)] sm:text-3xl">
              Kho Tài liệu Hóa học (Free &amp; Premium)
            </h1>
            <p className="mt-1 text-sm text-[var(--text-soft)]">
              Tệp lưu trong kho riêng tư, cấp liên kết tải ký ngắn hạn (≤ 5 phút)
              đúng quyền gói dịch vụ của bạn.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/lessons"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
            >
              ← Thư viện bài học
            </Link>
            <Link
              href="/pricing"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
            >
              Xem gói Premium
            </Link>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
          }}
          className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <Select
            aria-label="Lọc theo khối lớp"
            value={selectedGradeId}
            onChange={(e) => setSelectedGradeId(e.target.value)}
          >
            <option value="">Tất cả khối lớp</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Lọc theo gói truy cập"
            value={selectedTier}
            onChange={(e) => setSelectedTier(e.target.value as AccessTier | "")}
          >
            <option value="">Mọi gói (Free &amp; Premium)</option>
            <option value="FREE">Miễn phí (FREE)</option>
            <option value="PREMIUM">Nâng cao (PREMIUM)</option>
          </Select>

          {isVerifiedTeacher ? (
            <Select
              aria-label="Lọc đối tượng tài liệu"
              value={selectedAudience}
              onChange={(e) =>
                setSelectedAudience(e.target.value as ResourceAudience | "")
              }
            >
              <option value="">Tất cả tài liệu (Học sinh &amp; Giáo viên)</option>
              <option value="ALL">Học liệu chung</option>
              <option value="TEACHER_ONLY">
                Giáo án &amp; Đề kiểm tra (TEACHER_ONLY)
              </option>
            </Select>
          ) : null}

          <div className="flex gap-2">
            <Input
              aria-label="Tìm kiếm tài liệu"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm phiếu bài tập, giáo án..."
            />
            <Button type="submit" variant="secondary" aria-label="Tìm kiếm">
              <Search className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </form>
      </div>

      {downloadNotice ? (
        <Alert
          variant={downloadNotice.variant}
          title={
            downloadNotice.variant === "success"
              ? "Đã sẵn sàng tải xuống"
              : "Không thể tải tài liệu"
          }
        >
          {downloadNotice.text}
        </Alert>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          title="Chưa có tài liệu khớp bộ lọc"
          description="Hãy thử bỏ bớt bộ lọc khối lớp hoặc từ khóa để xem thêm tài liệu."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral">{item.gradeName}</Badge>
                  <Badge
                    variant={item.accessTier === "PREMIUM" ? "sun" : "mint"}
                  >
                    {item.accessTier === "PREMIUM" ? "Premium" : "Miễn phí"}
                  </Badge>
                  {item.audience === "TEACHER_ONLY" ? (
                    <Badge variant="periwinkle">
                      <GraduationCap className="mr-1 h-3 w-3" aria-hidden="true" />
                      Giáo viên
                    </Badge>
                  ) : null}
                </div>
                <CardTitle className="mt-2 line-clamp-2 text-base">
                  {item.title}
                </CardTitle>
                <CardDescription className="line-clamp-1">
                  Thuộc bài:{" "}
                  <Link
                    href={`/lessons/${item.lessonSlug}`}
                    className="font-semibold text-[var(--brand-periwinkle)] hover:underline"
                  >
                    {item.lessonTitle}
                  </Link>
                </CardDescription>
              </CardHeader>

              <CardContent className="flex-1 text-xs text-[var(--text-soft)]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.resourceType}
                  </span>
                  {item.pageCount ? <span>{item.pageCount} trang</span> : null}
                  <span>{item.downloadCount} lượt tải</span>
                </div>
              </CardContent>

              <CardFooter>
                {item.isLockedByPremium ? (
                  <Link
                    href="/pricing"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-warm)] bg-[var(--tint-butter)] px-4 py-2 text-xs font-extrabold text-[#9A6300]"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    {item.audience === "TEACHER_ONLY"
                      ? "Nâng cấp Giáo viên Pro để mở khóa"
                      : "Nâng cấp Premium để tải tài liệu"}
                  </Link>
                ) : item.hasDownloadableFile ? (
                  <Button
                    type="button"
                    variant="primary"
                    className="w-full"
                    disabled={downloadingId === item.id}
                    onClick={() => void handleDownload(item.id)}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {downloadingId === item.id
                      ? "Đang tạo liên kết tải..."
                      : "Tải xuống bảo mật (≤ 5 phút)"}
                  </Button>
                ) : item.externalUrl ? (
                  <a
                    href={item.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-bold text-[var(--text-ink)]"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    Mở học liệu liên kết
                  </a>
                ) : null}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

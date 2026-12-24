"use client";

import * as React from "react";
import Link from "next/link";
import type {
  AdminUserDetailDto,
  CurrentUserDto,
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
} from "@learnchemix/ui";
import { AdminShell } from "@/components/layout";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import { adminAdjustUserXp } from "@/lib/api-client/leaderboard";
import { fetchAdminUserDetail } from "@/lib/api-client/support-moderation";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export interface AdminUserDetailViewProps {
  userId: string;
}

export function AdminUserDetailView({ userId }: AdminUserDetailViewProps) {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [detail, setDetail] = React.useState<AdminUserDetailDto | null>(null);
  const [xpDelta, setXpDelta] = React.useState("50");
  const [xpReason, setXpReason] = React.useState("");
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger";
    text: string;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "forbidden" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");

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
    const [meRes, userRes] = await Promise.all([
      fetchCurrentUser(token),
      fetchAdminUserDetail(token, userId),
    ]);

    if (meRes.ok) setCurrentUser(meRes.data);
    if (!userRes.ok) {
      if (userRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (userRes.status === 403) {
        setErrorMessage(userRes.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(userRes.message);
      setState("error");
      return;
    }

    setDetail(userRes.data);
    setState("ready");
  }, [userId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleAdjustXp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    const delta = Number.parseInt(xpDelta, 10);
    if (!Number.isInteger(delta) || delta === 0) {
      setNotice({ variant: "danger", text: "Số điểm XP phải là số nguyên khác 0." });
      return;
    }
    setBusy(true);
    setNotice(null);
    const res = await adminAdjustUserXp(accessToken, userId, {
      xpDelta: delta,
      reason: xpReason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setXpReason("");
    setNotice({
      variant: "success",
      text: `Đã điều chỉnh ${delta > 0 ? `+${delta}` : delta} XP và ghi nhật ký kiểm toán.`,
    });
    await load();
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải hồ sơ người dùng..." />;
  }
  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập quản trị để xem hồ sơ"
        description="Yêu cầu tài khoản SUPER_ADMIN hoặc SUPPORT_AGENT có xác thực 2FA."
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
  if (state === "forbidden") {
    return (
      <ForbiddenState
        title="Không đủ quyền truy cập hồ sơ người dùng"
        description={errorMessage}
      />
    );
  }
  if (state === "error" || !detail || !currentUser) {
    return (
      <ErrorState
        title="Không thể tải hồ sơ người dùng"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const adminRole = currentUser.roles.includes("SUPER_ADMIN")
    ? "SUPER_ADMIN"
    : "SUPPORT_AGENT";

  return (
    <AdminShell
      activeId="users"
      role={adminRole}
      displayName={currentUser.displayName}
      twoFactorEnabled={currentUser.mfaVerified}
      title={`Hồ sơ người dùng: ${detail.displayName} (W26)`}
    >
      <div className="space-y-5">
        <div>
          <Link
            href="/admin/users"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-bold text-[var(--text-ink)]"
          >
            ← Quay lại danh sách người dùng
          </Link>
        </div>

        {notice ? (
          <Alert
            variant={notice.variant}
            title={notice.variant === "success" ? "Đã cập nhật" : "Lỗi"}
          >
            {notice.text}
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <CardDescription>Tổng điểm XP</CardDescription>
              <CardTitle className="text-2xl text-[var(--brand-periwinkle)]">
                {detail.totalXp.toLocaleString("vi-VN")} XP
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CardDescription>Chuỗi học hiện tại</CardDescription>
              <CardTitle className="text-2xl">
                {detail.currentStreakDays} ngày
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CardDescription>Hoàn thành học liệu</CardDescription>
              <CardTitle className="text-lg">
                {detail.lessonsCompletedCount} bài · {detail.gamesCompletedCount}{" "}
                game · {detail.quizAttemptsCount} quiz
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <CardDescription>Gói dịch vụ hiện tại</CardDescription>
              <CardTitle className="text-lg">{detail.activePlanCode}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Thông tin tài khoản</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <span className="text-[var(--text-soft)]">Tên hiển thị:</span>{" "}
              <strong>{detail.displayName}</strong>
            </div>
            <div>
              <span className="text-[var(--text-soft)]">Email:</span>{" "}
              <strong>
                {detail.email ?? "(Ẩn theo quyền tối thiểu SUPPORT_AGENT)"}
              </strong>
            </div>
            <div>
              <span className="text-[var(--text-soft)]">Vai trò:</span>{" "}
              {detail.roles.map((r) => (
                <Badge key={r} variant="periwinkle" className="mr-1">
                  {r}
                </Badge>
              ))}
            </div>
            <div>
              <span className="text-[var(--text-soft)]">Trạng thái:</span>{" "}
              <Badge variant={detail.status === "ACTIVE" ? "mint" : "danger"}>
                {detail.status}
              </Badge>
            </div>
            <div>
              <span className="text-[var(--text-soft)]">Nhóm tuổi / Đồng ý PH:</span>{" "}
              <strong>
                {detail.isUnder16 ? "Dưới 16 tuổi" : "Từ 16 tuổi"} (
                {detail.parentalConsentStatus ?? "Chưa gửi"})
              </strong>
            </div>
            <div>
              <span className="text-[var(--text-soft)]">Báo cáo liên quan:</span>{" "}
              <strong>{detail.reportsAgainstCount}</strong>
            </div>
          </CardContent>
        </Card>

        {detail.canManageRolesAndXp ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Điều chỉnh XP thủ công (chỉ SUPER_ADMIN · bắt buộc lý do &amp; audit)
              </CardTitle>
              <CardDescription>
                Nhập số dương để cộng bù hoặc số âm để trừ điểm (ghi dòng mới vào
                sổ cái bất biến <code>xp_transactions</code>).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleAdjustXp}
                className="grid grid-cols-1 gap-3 md:grid-cols-3"
              >
                <FormField id="w26-xp-delta" label="Số điểm XP (+/-)" required>
                  <Input
                    id="w26-xp-delta"
                    type="number"
                    value={xpDelta}
                    onChange={(e) => setXpDelta(e.target.value)}
                  />
                </FormField>
                <div className="md:col-span-2">
                  <FormField
                    id="w26-xp-reason"
                    label="Lý do điều chỉnh (tối thiểu 5 ký tự)"
                    required
                  >
                    <Input
                      id="w26-xp-reason"
                      value={xpReason}
                      onChange={(e) => setXpReason(e.target.value)}
                      placeholder="VD: Cộng bù XP theo ticket hỗ trợ #LC-2026-..."
                    />
                  </FormField>
                </div>
                <div className="md:col-span-3">
                  <Button type="submit" variant="primary" disabled={busy}>
                    {busy ? "Đang ghi sổ cái XP..." : "Xác nhận điều chỉnh XP"}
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

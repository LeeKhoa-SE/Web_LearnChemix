"use client";

import * as React from "react";
import Link from "next/link";
import { Lock, Plus, ShieldCheck } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AdminRevenueSummaryDto,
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
  EmptyState,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
  Tabs,
} from "@learnchemix/ui";
import { AdminShell } from "@/components/layout";
import {
  confirmAdminBankQrPayment,
  createAdminAdCampaign,
  fetchAdminPayments,
  fetchAdminRevenueSummary,
  refundAdminPayment,
  updateAdminAdPlacement,
  type AdminPaymentTransactionItemDto,
} from "@/lib/api-client/ads-analytics";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function formatVnd(v: number): string {
  return `${v.toLocaleString("vi-VN")} đ`;
}

export function AdminRevenueView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [days, setDays] = React.useState(30);
  const [summary, setSummary] = React.useState<AdminRevenueSummaryDto | null>(
    null,
  );
  const [payments, setPayments] = React.useState<
    AdminPaymentTransactionItemDto[]
  >([]);
  const [activeTab, setActiveTab] = React.useState("revenue");

  // New campaign form
  const [campPlacementId, setCampPlacementId] = React.useState("");
  const [campSponsor, setCampSponsor] = React.useState("");
  const [campTitle, setCampTitle] = React.useState("");
  const [campUrl, setCampUrl] = React.useState("https://learnchemix.edu.vn/pricing");
  const [campCpm, setCampCpm] = React.useState("18000");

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
    const [meRes, revRes] = await Promise.all([
      fetchCurrentUser(token),
      fetchAdminRevenueSummary(token, days),
    ]);

    if (meRes.ok) setCurrentUser(meRes.data);
    if (!revRes.ok) {
      if (revRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (revRes.status === 403) {
        setErrorMessage(revRes.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(revRes.message);
      setState("error");
      return;
    }

    setSummary(revRes.data);
    if (revRes.data.placements[0] && !campPlacementId) {
      setCampPlacementId(revRes.data.placements[0].id);
    }

    if (revRes.data.canManageAdsAndPayments) {
      const payRes = await fetchAdminPayments(token, 1, 20);
      if (payRes.ok) setPayments(payRes.data);
    }

    setState("ready");
  }, [days, campPlacementId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleTogglePlacement = async (
    placementId: string,
    nextEnabled: boolean,
  ) => {
    if (!accessToken) return;
    setBusy(true);
    setNotice(null);
    const res = await updateAdminAdPlacement(accessToken, placementId, {
      isEnabled: nextEnabled,
      reason: nextEnabled
        ? "Bật lại vị trí tài trợ giáo dục"
        : "Tạm tắt vị trí tài trợ giáo dục",
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: "Đã cập nhật vị trí quảng cáo và ghi nhật ký kiểm toán.",
    });
    await load();
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !campPlacementId) return;
    setBusy(true);
    setNotice(null);
    const res = await createAdminAdCampaign(accessToken, {
      placementId: campPlacementId,
      sponsorName: campSponsor.trim(),
      revenueType: "CONTENT_SPONSORSHIP",
      bannerTitle: campTitle.trim(),
      targetUrl: campUrl.trim() || null,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: "2027-12-31",
      cpmVnd: Number.parseInt(campCpm, 10) || 0,
      status: "ACTIVE",
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setCampSponsor("");
    setCampTitle("");
    setNotice({
      variant: "success",
      text: "Đã tạo chiến dịch tài trợ giáo dục an toàn và ghi audit log.",
    });
    await load();
  };

  const handleConfirmQr = async (txId: string) => {
    if (!accessToken) return;
    setBusy(true);
    const res = await confirmAdminBankQrPayment(accessToken, txId, {
      bankReferenceNote: `Đối soát thủ công VietQR ${new Date().toISOString().slice(0, 10)}`,
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: "Đã xác nhận thanh toán VietQR và kích hoạt gói (có audit log).",
    });
    await load();
  };

  const handleRefund = async (txId: string) => {
    if (!accessToken) return;
    setBusy(true);
    const res = await refundAdminPayment(accessToken, txId, {
      reason: "Hoàn tiền theo yêu cầu hỗ trợ đã xác minh từ phụ huynh/người dùng.",
    });
    setBusy(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    setNotice({
      variant: "success",
      text: "Đã đánh dấu hoàn tiền REFUNDED (giữ nguyên bản ghi gốc & ghi audit log).",
    });
    await load();
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải báo cáo Doanh thu & Quảng cáo..." />;
  }
  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập quản trị (2FA) để xem Doanh thu & Quảng cáo"
        description="Trang này chỉ dành cho SUPER_ADMIN và ANALYST đã xác thực 2FA."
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
        title="Không đủ quyền truy cập Doanh thu & Quảng cáo"
        description={errorMessage}
      />
    );
  }
  if (state === "error" || !summary || !currentUser) {
    return (
      <ErrorState
        title="Không thể tải báo cáo Doanh thu"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const adminRole = currentUser.roles.includes("SUPER_ADMIN")
    ? "SUPER_ADMIN"
    : "ANALYST";

  return (
    <AdminShell
      activeId="revenue"
      role={adminRole}
      displayName={currentUser.displayName}
      twoFactorEnabled={currentUser.mfaVerified}
      title="Doanh thu & Quảng cáo An toàn (W17)"
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[28px]">
              Doanh thu &amp; Kiểm soát quảng cáo
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-soft)]">
              Tách bạch doanh thu gói thực thu (VND) với doanh thu tài trợ hiển
              thị ước tính · Kiểm soát đủ 3 slot an toàn (QD-23).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[7, 30, 90].map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant={days === d ? "primary" : "secondary"}
                onClick={() => setDays(d)}
              >
                {d} ngày qua
              </Button>
            ))}
          </div>
        </div>

        {notice ? (
          <Alert
            variant={notice.variant}
            title={notice.variant === "success" ? "Thành công" : "Cần kiểm tra"}
          >
            {notice.text}
          </Alert>
        ) : null}

        {!summary.canManageAdsAndPayments ? (
          <Badge variant="neutral">
            Chế độ chỉ xem ẩn danh (ANALYST — QD-04)
          </Badge>
        ) : null}

        {/* Tách bạch 2 nguồn doanh thu theo QD-23 */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardDescription>
                Doanh thu gói thực thu (payment_transactions · SUCCEEDED)
              </CardDescription>
              <CardTitle className="text-2xl text-[var(--brand-periwinkle)]">
                {formatVnd(summary.totalSubscriptionRevenueVnd)}
              </CardTitle>
              <p className="text-xs text-[var(--text-soft)]">
                {summary.succeededTransactionsCount} giao dịch · HS Premium:{" "}
                {formatVnd(summary.studentPremiumRevenueVnd)} · GV Pro:{" "}
                {formatVnd(summary.teacherProRevenueVnd)}
              </p>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>
                Doanh thu quảng cáo/tài trợ ước tính (revenue_daily_metrics)
              </CardDescription>
              <CardTitle className="text-2xl text-[var(--brand-mint-deep)]">
                {formatVnd(summary.totalAdRevenueVnd)}
              </CardTitle>
              <p className="text-xs text-[var(--text-soft)]">
                Chỉ mang tính ước tính CPM — tách riêng khỏi doanh thu gói thực
                thu.
              </p>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Bảo vệ không gian học tập (QD-23)</CardDescription>
              <CardTitle className="flex items-center gap-2 text-lg text-[var(--brand-mint-deep)]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                Khóa cứng 100% trong bài học, thí nghiệm, game &amp; Quiz
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Tabs
          activeTabId={activeTab}
          onTabChange={setActiveTab}
          items={[
            {
              id: "revenue",
              label: "Biểu đồ Doanh thu tách bạch",
              content: (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      So sánh Thực thu gói vs Ước tính tài trợ theo ngày ({days} ngày)
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-[320px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={summary.dailySeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EF" />
                          <XAxis
                            dataKey="metricDate"
                            tick={{ fontSize: 11 }}
                            tickFormatter={(v: string) => v.slice(5)}
                          />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend />
                          <Bar
                            dataKey="subscriptionRevenueVnd"
                            name="Thực thu gói (VND)"
                            fill="#5148C9"
                            radius={[6, 6, 0, 0]}
                          />
                          <Bar
                            dataKey="adRevenueVnd"
                            name="Ước tính quảng cáo (VND)"
                            fill="#22B99A"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "ads",
              label: `Quản lý 3 Slot & Chiến dịch (${summary.placements.length})`,
              content: (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    {summary.placements.map((slot) => (
                      <Card key={slot.id}>
                        <CardHeader>
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="periwinkle">{slot.slotCode}</Badge>
                            <Badge variant={slot.isEnabled ? "mint" : "neutral"}>
                              {slot.isEnabled ? "Đang bật" : "Đang tắt"}
                            </Badge>
                          </div>
                          <CardTitle className="mt-2 text-base">
                            {slot.name}
                          </CardTitle>
                          <CardDescription>{slot.description}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="flex items-center gap-1.5 rounded-xl bg-[var(--tint-mint)]/60 px-3 py-2 text-xs font-bold text-[var(--brand-mint-deep)]">
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            Khóa cứng trong bài học / thí nghiệm / game / Quiz
                          </div>
                          {summary.canManageAdsAndPayments ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() =>
                                void handleTogglePlacement(
                                  slot.id,
                                  !slot.isEnabled,
                                )
                              }
                            >
                              {slot.isEnabled ? "Tạm tắt slot này" : "Bật lại slot"}
                            </Button>
                          ) : null}
                        </CardContent>
                      </Card>
                    ))}
                  </div>

                  {summary.canManageAdsAndPayments ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          Thêm chiến dịch tài trợ giáo dục mới (chỉ SUPER_ADMIN)
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <form
                          onSubmit={handleCreateCampaign}
                          className="grid grid-cols-1 gap-3 md:grid-cols-3"
                        >
                          <FormField id="camp-slot" label="Vị trí (1 trong 3 slot)" required>
                            <Select
                              id="camp-slot"
                              value={campPlacementId}
                              onChange={(e) => setCampPlacementId(e.target.value)}
                            >
                              {summary.placements.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.slotCode}
                                </option>
                              ))}
                            </Select>
                          </FormField>
                          <FormField id="camp-sponsor" label="Nhà tài trợ" required>
                            <Input
                              id="camp-sponsor"
                              value={campSponsor}
                              onChange={(e) => setCampSponsor(e.target.value)}
                              placeholder="VD: NXB Giáo dục STEM"
                              required
                            />
                          </FormField>
                          <FormField id="camp-cpm" label="CPM ước tính (VND)" required>
                            <Input
                              id="camp-cpm"
                              type="number"
                              value={campCpm}
                              onChange={(e) => setCampCpm(e.target.value)}
                            />
                          </FormField>
                          <div className="md:col-span-2">
                            <FormField id="camp-title" label="Tiêu đề biểu ngữ" required>
                              <Input
                                id="camp-title"
                                value={campTitle}
                                onChange={(e) => setCampTitle(e.target.value)}
                                placeholder="Sổ tay Hóa học GDPT 2018..."
                                required
                              />
                            </FormField>
                          </div>
                          <FormField id="camp-url" label="Link đích (bắt buộc https://)">
                            <Input
                              id="camp-url"
                              type="url"
                              value={campUrl}
                              onChange={(e) => setCampUrl(e.target.value)}
                            />
                          </FormField>
                          <div className="md:col-span-3">
                            <Button type="submit" variant="primary" disabled={busy}>
                              Lưu chiến dịch tài trợ
                            </Button>
                          </div>
                        </form>
                      </CardContent>
                    </Card>
                  ) : null}

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        Danh sách chiến dịch tài trợ ({summary.campaigns.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                      {summary.campaigns.map((c) => (
                        <div
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="periwinkle">{c.slotCode}</Badge>
                              <Badge variant={c.status === "ACTIVE" ? "mint" : "neutral"}>
                                {c.status}
                              </Badge>
                              <span className="font-bold text-[var(--text-ink)]">
                                {c.sponsorName}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[var(--text-soft)]">
                              {c.bannerTitle} · {c.totalImpressions} hiển thị ·{" "}
                              {c.totalClicks} nhấn · Ước tính:{" "}
                              <strong>{formatVnd(c.estimatedRevenueVnd)}</strong>
                            </p>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </div>
              ),
            },
            ...(summary.canManageAdsAndPayments
              ? [
                  {
                    id: "payments",
                    label: `Đối soát VietQR & Hoàn tiền (${payments.length})`,
                    content:
                      payments.length === 0 ? (
                        <EmptyState
                          title="Chưa có giao dịch thanh toán nào"
                          description="Các giao dịch nâng cấp gói Premium/Teacher Pro sẽ hiển thị tại đây để SUPER_ADMIN đối soát hoặc hoàn tiền."
                        />
                      ) : (
                        <div className="space-y-3">
                          {payments.map((tx) => (
                            <Card key={tx.id}>
                              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
                                <div className="space-y-1 text-sm">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <code className="font-mono text-xs font-bold text-[var(--brand-periwinkle)]">
                                      {tx.providerTxnRef}
                                    </code>
                                    <Badge variant="neutral">{tx.provider}</Badge>
                                    <Badge
                                      variant={
                                        tx.status === "SUCCEEDED"
                                          ? "mint"
                                          : tx.status === "PENDING"
                                            ? "sun"
                                            : "danger"
                                      }
                                    >
                                      {tx.status}
                                    </Badge>
                                  </div>
                                  <p className="text-xs text-[var(--text-soft)]">
                                    {tx.userDisplayName} · {tx.planName} (
                                    {tx.billingCycle}) ·{" "}
                                    <strong>{formatVnd(tx.amountVnd)}</strong>
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {tx.provider === "BANK_QR" &&
                                  tx.status === "PENDING" ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="primary"
                                      disabled={busy}
                                      onClick={() => void handleConfirmQr(tx.id)}
                                    >
                                      Xác nhận VietQR
                                    </Button>
                                  ) : null}
                                  {tx.status === "SUCCEEDED" ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="danger"
                                      disabled={busy}
                                      onClick={() => void handleRefund(tx.id)}
                                    >
                                      Hoàn tiền (Audit)
                                    </Button>
                                  ) : null}
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      ),
                  },
                ]
              : []),
          ]}
        />
      </div>
    </AdminShell>
  );
}

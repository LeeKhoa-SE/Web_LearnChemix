"use client";

import * as React from "react";
import Link from "next/link";
import { Download, RefreshCw } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AdminAnalyticsSummaryDto,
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
  LoadingState,
} from "@learnchemix/ui";
import { AdminShell } from "@/components/layout";
import {
  exportAdminAnalyticsCsv,
  fetchAdminAnalyticsSummary,
  recomputeAdminAnalyticsToday,
} from "@/lib/api-client/ads-analytics";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function AdminAnalyticsView() {
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [currentUser, setCurrentUser] = React.useState<CurrentUserDto | null>(
    null,
  );
  const [days, setDays] = React.useState(30);
  const [summary, setSummary] = React.useState<AdminAnalyticsSummaryDto | null>(
    null,
  );
  const [notice, setNotice] = React.useState<string | null>(null);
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
    const [meRes, anRes] = await Promise.all([
      fetchCurrentUser(token),
      fetchAdminAnalyticsSummary(token, days),
    ]);

    if (meRes.ok) setCurrentUser(meRes.data);
    if (!anRes.ok) {
      if (anRes.status === 401) {
        setState("unauthenticated");
        return;
      }
      if (anRes.status === 403) {
        setErrorMessage(anRes.message);
        setState("forbidden");
        return;
      }
      setErrorMessage(anRes.message);
      setState("error");
      return;
    }

    setSummary(anRes.data);
    setState("ready");
  }, [days]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const isSuperAdmin = Boolean(currentUser?.roles.includes("SUPER_ADMIN"));

  const handleRecompute = async () => {
    if (!accessToken) return;
    setBusy(true);
    setNotice(null);
    const res = await recomputeAdminAnalyticsToday(accessToken);
    setBusy(false);
    if (res.ok) {
      setNotice("Đã tính lại chỉ số tổng hợp ngày hôm nay từ dữ liệu gốc.");
      await load();
    }
  };

  const handleExportCsv = async () => {
    if (!accessToken) return;
    setBusy(true);
    const res = await exportAdminAnalyticsCsv(accessToken, days);
    setBusy(false);
    if (!res.ok) return;

    const blob = new Blob([res.data.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.data.filename;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(
      `Đã xuất báo cáo CSV ẩn danh (${res.data.filename}) và ghi audit log EXPORT_REPORT.`,
    );
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải Tổng quan phân tích từ bảng tổng hợp..." />;
  }
  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập quản trị (2FA) để xem Tổng quan phân tích"
        description="Trang phân tích chỉ dành cho SUPER_ADMIN và ANALYST đã xác thực 2FA."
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
        title="Không đủ quyền truy cập Tổng quan phân tích"
        description={errorMessage}
      />
    );
  }
  if (state === "error" || !summary || !currentUser) {
    return (
      <ErrorState
        title="Không thể tải số liệu phân tích"
        description={errorMessage}
        onRetry={() => void load()}
      />
    );
  }

  const adminRole = isSuperAdmin ? "SUPER_ADMIN" : "ANALYST";

  return (
    <AdminShell
      activeId="analytics"
      role={adminRole}
      displayName={currentUser.displayName}
      twoFactorEnabled={currentUser.mfaVerified}
      title="Tổng quan Phân tích Hệ thống (W09)"
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[28px]">
              Tổng quan hệ thống &amp; Phân tích
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-soft)]">
              Theo dõi lượt học sinh hoạt động, tỷ lệ hoàn thành bài học, doanh
              thu và sức khỏe hệ thống ẩn danh từ bảng tổng hợp.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isSuperAdmin ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleRecompute()}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Tổng hợp lại hôm nay
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => void handleExportCsv()}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Xuất CSV ẩn danh
            </Button>
          </div>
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
              {d} ngày
            </Button>
          ))}
          <Badge variant="neutral">
            Cập nhật Worker gần nhất:{" "}
            {summary.lastComputedAt
              ? new Date(summary.lastComputedAt).toLocaleString("vi-VN")
              : "Chưa chạy kỳ tổng hợp nào"}
          </Badge>
        </div>

        {notice ? (
          <Alert variant="success" title="Đã cập nhật">
            {notice}
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <CardDescription>Lượt học sinh hoạt động ({days} ngày)</CardDescription>
              <CardTitle className="text-2xl text-[var(--brand-periwinkle)]">
                {summary.totals.activeUsersSum.toLocaleString("vi-VN")}
              </CardTitle>
              <p className="text-xs text-[var(--text-soft)]">
                Tài khoản mới: +{summary.totals.newUsersSum}
              </p>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Hoàn thành bài học &amp; game</CardDescription>
              <CardTitle className="text-2xl text-[var(--brand-mint-deep)]">
                {summary.totals.lessonsCompletedSum} bài ·{" "}
                {summary.totals.gamesCompletedSum} game
              </CardTitle>
              <p className="text-xs text-[var(--text-soft)]">
                Thời lượng phiên TB: {summary.totals.avgSessionMinutes} phút
              </p>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Lượt hỏi Trợ lý Hóa học AI</CardDescription>
              <CardTitle className="text-2xl">
                {summary.totals.aiRequestsSum.toLocaleString("vi-VN")}
              </CardTitle>
              <p className="text-xs text-[var(--text-soft)]">
                Đếm theo hạn mức ngày nội bộ
              </p>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Doanh thu gói thực thu / QC ước tính</CardDescription>
              <CardTitle className="text-lg">
                {summary.totals.subscriptionRevenueVnd.toLocaleString("vi-VN")} đ
              </CardTitle>
              <p className="text-xs text-[var(--brand-mint-deep)]">
                Ước tính tài trợ:{" "}
                {summary.totals.adRevenueVnd.toLocaleString("vi-VN")} đ
              </p>
            </CardHeader>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Xu hướng học tập &amp; lượt hỏi AI theo ngày (Asia/Ho_Chi_Minh)
            </CardTitle>
            <CardDescription>
              Đọc trực tiếp từ <code>analytics_daily_summary</code> theo công
              thức định nghĩa tại <code>docs/api/metrics.md</code>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={summary.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EF" />
                  <XAxis
                    dataKey="metricDate"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="activeUsersCount"
                    name="Người học hoạt động"
                    stroke="#5148C9"
                    strokeWidth={2.5}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="lessonsCompletedCount"
                    name="Bài học hoàn thành"
                    stroke="#22B99A"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="aiRequestsCount"
                    name="Lượt hỏi AI"
                    stroke="#FF765E"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}

import Link from "next/link";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { Badge, Button, Card } from "@learnchemix/ui";
import { CompactFooter, PublicNavbar } from "@/components/layout";
import { fetchApiHealth } from "@/lib/api-client/health";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await fetchApiHealth();

  return (
    <div className="flex min-h-screen flex-col">
      <PublicNavbar activeHref="/" />

      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
          <Card className="grid gap-6 p-6 lg:grid-cols-[1.35fr_1fr] lg:p-8">
            <div className="flex flex-col justify-center gap-4">
              <Badge variant="periwinkle" className="w-fit">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                GĐ0 · NỀN MÓNG &amp; DESIGN SYSTEM
              </Badge>
              <h1 className="text-3xl font-extrabold leading-tight text-[var(--text-ink)] sm:text-4xl">
                Nền tảng học Hóa học THCS &amp; THPT chuẩn GDPT 2018
              </h1>
              <p className="text-base leading-relaxed text-[var(--text-soft)]">
                Hệ thống đang chạy trên kiến trúc pnpm monorepo gồm Next.js App
                Router, NestJS Modular Monolith và gói giao diện dùng chung
                LearnChemix đồng bộ Figma WebUI.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/design-system"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Mở thư viện Design System →
                </Link>
                <Button variant="secondary" type="button">
                  Sẵn sàng GĐ1
                </Button>
              </div>
            </div>

            <aside
              aria-label="Trạng thái kết nối máy chủ API"
              className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-ink)]">
                    Kiểm tra kết nối API
                  </h2>
                  <p className="text-sm text-[var(--text-soft)]">
                    Endpoint: <code className="font-mono">/api/health</code>
                  </p>
                </div>
                {health.ok ? (
                  <Badge variant="mint" className="shrink-0">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Đang hoạt động
                  </Badge>
                ) : (
                  <Badge variant="sun" className="shrink-0">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    Chưa kết nối
                  </Badge>
                )}
              </div>

              {health.ok ? (
                <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div className="min-w-0 rounded-lg bg-[var(--bg-surface)] p-3">
                    <dt className="text-xs text-[var(--text-soft)]">Dịch vụ</dt>
                    <dd className="break-words font-semibold text-[var(--text-ink)]">
                      {health.data.service}
                    </dd>
                  </div>
                  <div className="min-w-0 rounded-lg bg-[var(--bg-surface)] p-3">
                    <dt className="text-xs text-[var(--text-soft)]">Múi giờ</dt>
                    <dd className="break-words font-semibold text-[var(--text-ink)]">
                      {health.data.timezone}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="rounded-lg bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-soft)]">
                  {health.message}
                </p>
              )}
            </aside>
          </Card>
        </div>
      </main>

      <CompactFooter />
    </div>
  );
}

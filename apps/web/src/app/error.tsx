"use client";

import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  buttonVariants,
} from "@learnchemix/ui";
import { CompactFooter } from "@/components/layout/footer";
import { LearnChemixBrand } from "@/components/layout/brand-logo";

export interface RootErrorProps {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}

export default function RootError({ retry, reset }: RootErrorProps) {
  const handleRetry = () => {
    if (typeof retry === "function") {
      retry();
      return;
    }
    if (typeof reset === "function") {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex min-h-[72px] w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="LearnChemix — Trang chủ"
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
          >
            <LearnChemixBrand variant="light" size="md" />
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <Card className="w-full max-w-xl border-[var(--state-danger)]/25">
          <CardContent
            role="alert"
            aria-live="assertive"
            className="flex flex-col items-center gap-5 p-6 text-center sm:p-10"
          >
            <div className="flex flex-col items-center gap-3">
              <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--tint-danger)] text-[var(--state-danger)]">
                <AlertTriangle className="h-7 w-7" aria-hidden="true" />
              </div>
              <Badge variant="danger">Sự cố hệ thống · 500</Badge>
            </div>

            <div className="max-w-md space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-ink)] sm:text-3xl">
                Đã xảy ra sự cố tạm thời
              </h1>
              <p className="text-sm leading-relaxed text-[var(--text-soft)] sm:text-base">
                Hệ thống gặp trục trặc trong lúc xử lý yêu cầu của bạn. Bạn vui
                lòng thử lại sau giây lát hoặc quay về trang chủ để tiếp tục
                học.
              </p>
            </div>

            <div className="flex w-full flex-col items-stretch justify-center gap-3 pt-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleRetry}
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                Thử lại
              </Button>
              <Link
                href="/"
                className={buttonVariants({ variant: "secondary", size: "md" })}
              >
                <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                Về trang chủ
              </Link>
              <Link
                href="/help"
                className={buttonVariants({ variant: "ghost", size: "md" })}
              >
                Báo lỗi &amp; Trợ giúp
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>

      <CompactFooter />
    </div>
  );
}

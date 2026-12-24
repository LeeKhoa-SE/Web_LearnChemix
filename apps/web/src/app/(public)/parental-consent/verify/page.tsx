import * as React from "react";
import type { Metadata } from "next";
import { LoadingState } from "@learnchemix/ui";
import { CompactFooter, PublicNavbar } from "@/components/layout";
import { ParentalConsentVerifyPanel } from "@/features/auth/parental-consent-verify";

export const metadata: Metadata = {
  title: "Xác nhận đồng ý phụ huynh — LearnChemix",
};

export default function ParentalConsentVerifyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/parental-consent/verify" />
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <React.Suspense
          fallback={<LoadingState title="Đang kiểm tra liên kết xác nhận..." />}
        >
          <ParentalConsentVerifyPanel />
        </React.Suspense>
      </main>
      <CompactFooter />
    </div>
  );
}

import * as React from "react";
import type { Metadata } from "next";
import { LoadingState } from "@learnchemix/ui";
import { FullFooter, PublicNavbar } from "@/components/layout";
import { PricingReturnView } from "@/features/monetization/pricing-return-view";

export const metadata: Metadata = {
  title: "Kết quả giao dịch thanh toán — LearnChemix",
};

export default function PricingReturnPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/pricing" />
      <main className="flex-1">
        <React.Suspense
          fallback={
            <div className="mx-auto max-w-xl px-4 py-12">
              <LoadingState title="Đang tải kết quả giao dịch..." />
            </div>
          }
        >
          <PricingReturnView />
        </React.Suspense>
      </main>
      <FullFooter />
    </div>
  );
}

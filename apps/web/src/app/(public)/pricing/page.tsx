import type { Metadata } from "next";
import { FullFooter, PublicNavbar } from "@/components/layout";
import { PricingView } from "@/features/monetization/pricing-view";

export const metadata: Metadata = {
  title: "Bảng giá gói Học sinh Premium & Giáo viên Pro — LearnChemix",
  description:
    "So sánh gói Miễn phí, Học sinh Premium (49.000đ/tháng) và Giáo viên Pro (79.000đ/tháng), tiết kiệm 10% khi đóng năm, gia hạn thủ công minh bạch.",
};

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/pricing" />
      <main className="flex-1">
        <PricingView />
      </main>
      <FullFooter />
    </div>
  );
}

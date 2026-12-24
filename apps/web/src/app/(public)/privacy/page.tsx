import type { Metadata } from "next";
import { FullFooter, PublicNavbar } from "@/components/layout";
import { PrivacyPolicyView } from "@/features/privacy/privacy-policy-view";

export const metadata: Metadata = {
  title: "Chính sách quyền riêng tư & An toàn học sinh — LearnChemix",
  description:
    "Nguyên tắc thu thập dữ liệu tối thiểu, bảo vệ học sinh dưới 16 tuổi, minh bạch AI Tutor, quảng cáo an toàn và quyền xuất/xóa dữ liệu cá nhân.",
};

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/privacy" />
      <main className="flex-1">
        <PrivacyPolicyView />
      </main>
      <FullFooter />
    </div>
  );
}

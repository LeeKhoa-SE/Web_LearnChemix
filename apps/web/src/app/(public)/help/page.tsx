import type { Metadata } from "next";
import { FullFooter, PublicNavbar } from "@/components/layout";
import { HelpCenterView } from "@/features/help/help-center-view";

export const metadata: Metadata = {
  title: "Trung tâm trợ giúp & Liên hệ — LearnChemix",
  description:
    "Giải đáp câu hỏi thường gặp về tài khoản, điểm XP, khóa AI khi chơi, an toàn học sinh và gửi yêu cầu hỗ trợ qua Email.",
};

export default function HelpPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/help" />
      <main className="flex-1">
        <HelpCenterView />
      </main>
      <FullFooter />
    </div>
  );
}

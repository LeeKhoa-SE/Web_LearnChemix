import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { AiTutorView } from "@/features/ai-tutor/ai-tutor-view";

export const metadata: Metadata = {
  title: "Trợ lý Hóa học AI — LearnChemix",
};

export default function AiTutorPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/ai-tutor" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <AiTutorView />
      </main>
      <CompactFooter />
    </div>
  );
}

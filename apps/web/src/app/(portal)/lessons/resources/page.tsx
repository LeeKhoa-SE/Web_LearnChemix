import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { LessonResourcesView } from "@/features/monetization/lesson-resources-view";

export const metadata: Metadata = {
  title: "Kho tài liệu Hóa học Free & Premium — LearnChemix",
};

export default function LessonResourcesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/lessons" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <LessonResourcesView />
      </main>
      <CompactFooter />
    </div>
  );
}

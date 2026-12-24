import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { LessonLibraryView } from "@/features/lessons/lesson-library-view";

export const metadata: Metadata = {
  title: "Thư viện bài học Hóa học — LearnChemix",
};

export default function LessonsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/lessons" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <LessonLibraryView />
      </main>
      <CompactFooter />
    </div>
  );
}

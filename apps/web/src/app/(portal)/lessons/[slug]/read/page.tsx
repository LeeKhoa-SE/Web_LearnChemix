import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { LessonReaderView } from "@/features/lessons/lesson-reader-view";

export const metadata: Metadata = {
  title: "Đọc bài học — LearnChemix",
};

export default async function LessonReaderPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/lessons" />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <LessonReaderView slug={slug} />
      </main>
      <CompactFooter />
    </div>
  );
}

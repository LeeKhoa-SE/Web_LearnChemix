import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { LessonDetailView } from "@/features/lessons/lesson-detail-view";

export const metadata: Metadata = {
  title: "Chi tiết bài học — LearnChemix",
};

export default async function LessonDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/lessons" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <LessonDetailView slug={slug} />
      </main>
      <CompactFooter />
    </div>
  );
}

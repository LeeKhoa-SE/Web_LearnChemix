import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { ExperimentDetailView } from "@/features/experiments/experiment-detail-view";

export const metadata: Metadata = {
  title: "Thí nghiệm tương tác 2D — LearnChemix",
};

export default async function ExperimentDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/experiments" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <ExperimentDetailView slug={slug} />
      </main>
      <CompactFooter />
    </div>
  );
}

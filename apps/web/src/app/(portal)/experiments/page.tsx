import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { ExperimentLibraryView } from "@/features/experiments/experiment-library-view";

export const metadata: Metadata = {
  title: "Thư viện Thí nghiệm 2D — LearnChemix",
};

export default function ExperimentsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/experiments" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <ExperimentLibraryView />
      </main>
      <CompactFooter />
    </div>
  );
}

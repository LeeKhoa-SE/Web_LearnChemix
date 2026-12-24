import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { LeaderboardView } from "@/features/leaderboard/leaderboard-view";

export const metadata: Metadata = {
  title: "Bảng xếp hạng Hóa học — LearnChemix",
};

export default function LeaderboardPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/leaderboard" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <LeaderboardView />
      </main>
      <CompactFooter />
    </div>
  );
}

import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GamePlayView } from "@/features/games/game-play-view";

export const metadata: Metadata = {
  title: "Chơi Thí nghiệm Mô phỏng — LearnChemix",
};

export default async function GamePlayPage({
  params,
}: {
  params: Promise<{ levelId: string }>;
}) {
  const { levelId } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/games" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <GamePlayView levelId={levelId} />
      </main>
      <CompactFooter />
    </div>
  );
}

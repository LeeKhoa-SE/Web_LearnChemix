import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GameResultView } from "@/features/games/game-result-view";

export const metadata: Metadata = {
  title: "Kết quả Trò chơi Mô phỏng — LearnChemix",
};

export default async function GameSessionResultPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/games" />
      <main className="mx-auto w-full max-w-[1000px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <GameResultView sessionId={sessionId} />
      </main>
      <CompactFooter />
    </div>
  );
}

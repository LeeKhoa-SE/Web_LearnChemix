import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GameHubView } from "@/features/games/game-hub-view";

export const metadata: Metadata = {
  title: "Sảnh Trò chơi Mô phỏng Hóa học — LearnChemix",
};

export default function GamesHubPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/games" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <GameHubView />
      </main>
      <CompactFooter />
    </div>
  );
}

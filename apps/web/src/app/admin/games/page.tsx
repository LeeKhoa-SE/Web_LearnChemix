import type { Metadata } from "next";
import { AdminGamesPanel } from "@/features/admin/admin-games-panel";

export const metadata: Metadata = {
  title: "Admin · Quản lý Trò chơi & Kịch bản — LearnChemix",
};

export default function AdminGamesPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminGamesPanel />
    </div>
  );
}

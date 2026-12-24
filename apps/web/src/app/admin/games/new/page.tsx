import type { Metadata } from "next";
import { AdminGameEditorPanel } from "@/features/admin/admin-game-editor-panel";

export const metadata: Metadata = {
  title: "Admin · Tạo màn chơi mới — LearnChemix",
};

export default function AdminGamesNewPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminGameEditorPanel />
    </div>
  );
}

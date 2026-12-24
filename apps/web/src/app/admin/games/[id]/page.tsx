import type { Metadata } from "next";
import { AdminGameEditorPanel } from "@/features/admin/admin-game-editor-panel";

export const metadata: Metadata = {
  title: "Admin · Chỉnh sửa màn chơi — LearnChemix",
};

export default async function AdminGameEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminGameEditorPanel levelId={id} />
    </div>
  );
}

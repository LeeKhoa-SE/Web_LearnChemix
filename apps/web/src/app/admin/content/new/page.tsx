import type { Metadata } from "next";
import { AdminContentEditorPanel } from "@/features/admin/admin-content-editor-panel";

export const metadata: Metadata = {
  title: "Admin · Tạo bài học mới — LearnChemix",
};

export default function AdminContentNewPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminContentEditorPanel />
    </div>
  );
}

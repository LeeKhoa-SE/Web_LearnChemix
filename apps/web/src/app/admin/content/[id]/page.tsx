import type { Metadata } from "next";
import { AdminContentEditorPanel } from "@/features/admin/admin-content-editor-panel";

export const metadata: Metadata = {
  title: "Admin · Chỉnh sửa bài học — LearnChemix",
};

export default async function AdminContentEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminContentEditorPanel lessonId={id} />
    </div>
  );
}

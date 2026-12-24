import type { Metadata } from "next";
import { AdminExperimentEditorPanel } from "@/features/admin/admin-experiment-editor-panel";

export const metadata: Metadata = {
  title: "Admin · Chỉnh sửa thí nghiệm 2D — LearnChemix",
};

export default async function AdminExperimentEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminExperimentEditorPanel experimentId={id} />
    </div>
  );
}

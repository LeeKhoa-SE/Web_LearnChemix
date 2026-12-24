import type { Metadata } from "next";
import { AdminExperimentEditorPanel } from "@/features/admin/admin-experiment-editor-panel";

export const metadata: Metadata = {
  title: "Admin · Tạo thí nghiệm 2D mới — LearnChemix",
};

export default function AdminExperimentNewPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminExperimentEditorPanel />
    </div>
  );
}

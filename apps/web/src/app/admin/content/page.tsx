import type { Metadata } from "next";
import { AdminContentListPanel } from "@/features/admin/admin-content-list-panel";

export const metadata: Metadata = {
  title: "Admin · Quản lý học liệu — LearnChemix",
};

export default function AdminContentPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminContentListPanel />
    </div>
  );
}

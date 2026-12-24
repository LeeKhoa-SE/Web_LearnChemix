import type { Metadata } from "next";
import { AdminReportsView } from "@/features/admin/admin-reports-view";

export const metadata: Metadata = {
  title: "Admin · Hỗ trợ & Kiểm duyệt An toàn — LearnChemix",
};

export default function AdminReportsPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminReportsView />
    </div>
  );
}

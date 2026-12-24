import type { Metadata } from "next";
import { AdminRevenueView } from "@/features/admin/admin-revenue-view";

export const metadata: Metadata = {
  title: "Admin · Doanh thu & Quảng cáo An toàn — LearnChemix",
};

export default function AdminRevenuePage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminRevenueView />
    </div>
  );
}

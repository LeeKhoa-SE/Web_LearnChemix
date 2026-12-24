import type { Metadata } from "next";
import { AdminAnalyticsView } from "@/features/admin/admin-analytics-view";

export const metadata: Metadata = {
  title: "Admin · Tổng quan Phân tích Hệ thống — LearnChemix",
};

export default function AdminAnalyticsPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminAnalyticsView />
    </div>
  );
}

import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { StudentDashboardView } from "@/features/dashboard/student-dashboard-view";

export const metadata: Metadata = {
  title: "Tổng quan học tập — LearnChemix",
};

export default function DashboardPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/dashboard" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <StudentDashboardView />
      </main>
      <CompactFooter />
    </div>
  );
}

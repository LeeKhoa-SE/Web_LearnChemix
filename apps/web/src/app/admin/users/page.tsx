import type { Metadata } from "next";
import { AdminUsersPanel } from "@/features/admin/admin-users-panel";

export const metadata: Metadata = {
  title: "Admin · Quản lý người dùng — LearnChemix",
};

export default function AdminUsersPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminUsersPanel />
    </div>
  );
}

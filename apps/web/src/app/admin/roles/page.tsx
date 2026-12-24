import type { Metadata } from "next";
import { AdminRolesPanel } from "@/features/admin/admin-roles-panel";

export const metadata: Metadata = {
  title: "Admin · Vai trò & Bảo mật — LearnChemix",
};

export default function AdminRolesPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminRolesPanel />
    </div>
  );
}

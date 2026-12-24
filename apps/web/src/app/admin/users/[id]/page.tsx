import type { Metadata } from "next";
import { AdminUserDetailView } from "@/features/admin/admin-user-detail-view";

export const metadata: Metadata = {
  title: "Admin · Hồ sơ người dùng — LearnChemix",
};

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminUserDetailView userId={id} />
    </div>
  );
}

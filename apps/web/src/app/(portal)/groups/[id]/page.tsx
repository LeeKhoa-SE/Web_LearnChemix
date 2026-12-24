import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GroupDetailView } from "@/features/groups/group-detail-view";

export const metadata: Metadata = {
  title: "Chi tiết Nhóm học tập & Thảo luận — LearnChemix",
};

export default async function GroupDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/groups" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <GroupDetailView groupId={id} />
      </main>
      <CompactFooter />
    </div>
  );
}

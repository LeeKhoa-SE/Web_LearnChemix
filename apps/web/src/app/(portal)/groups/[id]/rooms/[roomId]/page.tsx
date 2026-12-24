import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GroupRoomView } from "@/features/groups/group-room-view";

export const metadata: Metadata = {
  title: "Phòng chơi nhóm trực tuyến — LearnChemix",
};

export default async function GroupRoomPage({
  params,
}: {
  params: Promise<{ id: string; roomId: string }>;
}) {
  const { id, roomId } = await params;
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/groups" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <GroupRoomView groupId={id} roomId={roomId} />
      </main>
      <CompactFooter />
    </div>
  );
}

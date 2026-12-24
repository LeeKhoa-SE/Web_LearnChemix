import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GroupsJoinCreateView } from "@/features/groups/groups-join-create-view";

export const metadata = {
  title: "Tạo hoặc tham gia nhóm học | LearnChemix",
  description: "Nhập mã mời tham gia lớp học của giáo viên hoặc tạo nhóm học Hóa riêng tư.",
};

export default function GroupsJoinPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/groups" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <GroupsJoinCreateView />
      </main>
      <CompactFooter />
    </div>
  );
}

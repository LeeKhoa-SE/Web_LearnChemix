import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { GroupsListView } from "@/features/groups/groups-list-view";

export const metadata = {
  title: "Nhóm học tập & Bài tập lớp | LearnChemix",
  description: "Quản lý nhóm học tập riêng tư và theo dõi bài tập Hóa học được giáo viên giao.",
};

export default function GroupsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/groups" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <GroupsListView />
      </main>
      <CompactFooter />
    </div>
  );
}

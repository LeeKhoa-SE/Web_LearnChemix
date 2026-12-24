import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { TeacherOverviewView } from "@/features/teachers/teacher-overview-view";

export const metadata = {
  title: "Không gian Giáo viên | LearnChemix",
  description: "Quản lý lớp học Hóa học, giao bài và theo dõi bảng điểm cho Giáo viên đã xác minh.",
};

export default function TeacherPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/teacher" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <TeacherOverviewView />
      </main>
      <CompactFooter />
    </div>
  );
}

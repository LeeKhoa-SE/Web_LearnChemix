import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { TeacherAssignView } from "@/features/teachers/teacher-assign-view";

export const metadata = {
  title: "Giao bài cho lớp | LearnChemix Giáo viên",
  description: "Giao Bộ Quiz, Bài học, Thí nghiệm 2D hoặc Trò chơi mô phỏng cho lớp học.",
};

export default async function TeacherAssignPage({
  searchParams,
}: {
  searchParams: Promise<{ groupId?: string | string[] }>;
}) {
  const { groupId } = await searchParams;
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/teacher" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <TeacherAssignView initialGroupId={typeof groupId === "string" ? groupId : ""} />
      </main>
      <CompactFooter />
    </div>
  );
}

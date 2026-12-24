import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { TeacherClassDetailView } from "@/features/teachers/teacher-class-detail-view";

export const metadata = {
  title: "Chi tiết Lớp học & Bảng điểm | LearnChemix Giáo viên",
  description: "Bảng điểm lớp học, duyệt thành viên và xuất Excel bảng điểm an toàn.",
};

export default async function TeacherClassDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/teacher" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <TeacherClassDetailView groupId={id} />
      </main>
      <CompactFooter />
    </div>
  );
}

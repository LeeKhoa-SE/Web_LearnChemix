import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { QuizGenerateView } from "@/features/quizzes/quiz-generate-view";

export const metadata = {
  title: "Sinh Bộ Quiz Ngẫu nhiên | LearnChemix",
  description:
    "Tạo nhanh bộ Quiz trắc nghiệm Hóa học ngẫu nhiên theo khối lớp, chuyên đề và mức độ chuẩn GDPT 2018.",
};

export default function QuizGeneratePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/quizzes" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <QuizGenerateView />
      </main>
      <CompactFooter />
    </div>
  );
}

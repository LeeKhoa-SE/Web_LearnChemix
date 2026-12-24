import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { QuizLibraryView } from "@/features/quizzes/quiz-library-view";

export const metadata = {
  title: "Bộ Quiz Hóa học | LearnChemix",
  description:
    "Thư viện bộ Quiz Hóa học lớp 8–12 chuẩn GDPT 2018: sinh đề ngẫu nhiên, tự soạn bộ câu hỏi và chấm điểm server.",
};

export default function QuizzesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/quizzes" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <QuizLibraryView />
      </main>
      <CompactFooter />
    </div>
  );
}

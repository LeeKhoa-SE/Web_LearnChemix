import * as React from "react";
import { LoadingState } from "@learnchemix/ui";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { QuizCreateView } from "@/features/quizzes/quiz-create-view";

export const metadata = {
  title: "Tự soạn Bộ Quiz | LearnChemix",
  description:
    "Tự soạn bộ câu hỏi trắc nghiệm Hóa học lớp 8–12 chuẩn GDPT 2018 để ôn tập.",
};

export default function QuizCreatePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/quizzes" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <React.Suspense
          fallback={<LoadingState title="Đang mở trình soạn Bộ Quiz..." />}
        >
          <QuizCreateView />
        </React.Suspense>
      </main>
      <CompactFooter />
    </div>
  );
}

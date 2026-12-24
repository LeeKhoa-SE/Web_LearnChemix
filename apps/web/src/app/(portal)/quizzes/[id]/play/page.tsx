import * as React from "react";
import { LoadingState } from "@learnchemix/ui";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { QuizPlayView } from "@/features/quizzes/quiz-play-view";

export const metadata = {
  title: "Làm bài Quiz Hóa học | LearnChemix",
  description:
    "Phòng làm bài trắc nghiệm Hóa học chấm điểm server, khóa AI Tutor và không quảng cáo.",
};

export default async function QuizPlayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <AppPortalNavbar activeHref="/quizzes" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <React.Suspense
          fallback={<LoadingState title="Đang tải phòng làm bài Quiz..." />}
        >
          <QuizPlayView quizId={id} />
        </React.Suspense>
      </main>
      <CompactFooter />
    </div>
  );
}

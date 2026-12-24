import type { QuizAttemptWithFullRecord } from "./quizzes.mapper";
import { toQuizAttemptDetailDto } from "./quizzes.mapper";

function buildAttemptRecord(
  assignmentId: string | null,
): QuizAttemptWithFullRecord {
  const now = new Date("2026-12-24T08:00:00.000Z");
  return {
    id: "00000000-0000-4000-8000-000000000101",
    quizId: "00000000-0000-4000-8000-000000000201",
    userId: "00000000-0000-4000-8000-000000000301",
    assignmentId,
    status: "SUBMITTED",
    correctCount: 4,
    totalQuestions: 5,
    score10: 8 as unknown as QuizAttemptWithFullRecord["score10"],
    xpAwarded: 20,
    startedAt: now,
    expiresAt: new Date("2026-12-24T08:30:00.000Z"),
    submittedAt: new Date("2026-12-24T08:10:00.000Z"),
    assignment: assignmentId
      ? {
          id: assignmentId,
          shuffleQuestions: false,
          shuffleOptions: false,
          dueAt: null,
          showAnswersAfterDue: false,
        }
      : null,
    quiz: {
      id: "00000000-0000-4000-8000-000000000201",
      creatorId: "00000000-0000-4000-8000-000000000401",
      gradeId: "00000000-0000-4000-8000-000000000501",
      quizSource: "TEACHER_CURATED",
      title: "Kiểm tra Mol lớp 8",
      description: null,
      topicIds: [],
      difficultyFilter: "MIXED",
      visibility: "PRIVATE",
      timeLimitMinutes: 30,
      questionCount: 5,
      status: "PUBLISHED",
      createdAt: now,
      updatedAt: now,
      grade: { name: "Lớp 8" },
      questions: [],
    },
    answers: [],
  };
}

describe("toQuizAttemptDetailDto", () => {
  it("trả đúng assignmentId khi lượt làm thuộc bài tập giao", () => {
    const assignmentId = "00000000-0000-4000-8000-000000000901";
    const dto = toQuizAttemptDetailDto(buildAttemptRecord(assignmentId));
    expect(dto.assignmentId).toBe(assignmentId);
  });

  it("trả null cho assignmentId khi lượt làm là tự luyện", () => {
    const dto = toQuizAttemptDetailDto(buildAttemptRecord(null));
    expect(dto.assignmentId).toBeNull();
  });
});

import type {
  AdminBankQuestionDto,
  AdminPendingPublicQuizDto,
  QuizAttemptDetailDto,
  QuizAttemptReviewItemDto,
  QuizAttemptSummaryDto,
  QuizEditableQuestionDto,
  QuizListItemDto,
  QuizPlayQuestionDto,
} from "@learnchemix/api-contracts";
import {
  deterministicShuffleItems,
  quizTopicIdsJsonSchema,
} from "@learnchemix/shared-validation";
import type { Prisma } from "@prisma/client";

export type QuizWithMetaRecord = Prisma.QuizGetPayload<{
  include: {
    grade: { select: { code: true; name: true } };
    creator: { select: { displayName: true } };
    _count: { select: { attempts: true } };
  };
}>;

export type QuizQuestionWithContentRecord = Prisma.QuizQuestionGetPayload<{
  include: {
    options: { orderBy: { sortOrder: "asc" } };
    bankQuestion: {
      include: {
        options: { orderBy: { sortOrder: "asc" } };
      };
    };
  };
}>;

export type QuizAttemptWithFullRecord = Prisma.QuizAttemptGetPayload<{
  include: {
    assignment: {
      select: {
        id: true;
        shuffleQuestions: true;
        shuffleOptions: true;
        dueAt: true;
        showAnswersAfterDue: true;
      };
    };
    quiz: {
      include: {
        grade: { select: { name: true } };
        questions: {
          orderBy: { orderIndex: "asc" };
          include: {
            options: { orderBy: { sortOrder: "asc" } };
            bankQuestion: {
              include: {
                options: { orderBy: { sortOrder: "asc" } };
              };
            };
          };
        };
      };
    };
    answers: true;
  };
}>;

export type AdminBankQuestionRecord = Prisma.QuestionBankGetPayload<{
  include: {
    grade: { select: { code: true; name: true } };
    topic: { select: { title: true } };
    creator: { select: { displayName: true } };
    options: { orderBy: { sortOrder: "asc" } };
  };
}>;

export function parseTopicIds(raw: unknown): string[] {
  const parsed = quizTopicIdsJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function toQuizListItemDto(
  quiz: QuizWithMetaRecord,
  currentUserId: string,
  bestScore10: number | null,
): QuizListItemDto {
  const attemptsCount = quiz._count.attempts;
  return {
    id: quiz.id,
    creatorId: quiz.creatorId,
    creatorDisplayName: quiz.creator.displayName,
    quizSource: quiz.quizSource,
    title: quiz.title,
    description: quiz.description,
    gradeId: quiz.gradeId,
    gradeCode: quiz.grade.code,
    gradeName: quiz.grade.name,
    topicIds: parseTopicIds(quiz.topicIds),
    difficultyFilter: quiz.difficultyFilter,
    visibility: quiz.visibility,
    timeLimitMinutes: quiz.timeLimitMinutes,
    questionCount: quiz.questionCount,
    status: quiz.status,
    attemptsCount,
    isLockedForEdit: attemptsCount > 0,
    isOwner: quiz.creatorId === currentUserId,
    bestScore10,
    createdAt: quiz.createdAt.toISOString(),
    updatedAt: quiz.updatedAt.toISOString(),
  };
}

/**
 * Tách TUYỆT ĐỐI `isCorrect` và lời giải trước khi gửi xuống client (Bất biến 1).
 */
export function toPlayQuestionDto(
  question: QuizQuestionWithContentRecord,
): QuizPlayQuestionDto {
  if (question.bankQuestion) {
    return {
      id: question.id,
      orderIndex: question.orderIndex,
      promptMarkdown: question.bankQuestion.promptMarkdown,
      difficulty: question.difficulty,
      points: question.points,
      options: question.bankQuestion.options.map((opt) => ({
        optionKey: opt.optionKey,
        contentText: opt.contentText,
      })),
    };
  }

  return {
    id: question.id,
    orderIndex: question.orderIndex,
    promptMarkdown: question.customPrompt ?? "",
    difficulty: question.difficulty,
    points: question.points,
    options: question.options.map((opt) => ({
      optionKey: opt.optionKey,
      contentText: opt.contentText,
    })),
  };
}

export function toEditableQuestionsDto(
  questions: QuizQuestionWithContentRecord[],
): QuizEditableQuestionDto[] {
  return questions.map((q) => ({
    id: q.id,
    orderIndex: q.orderIndex,
    customPrompt: q.customPrompt ?? q.bankQuestion?.promptMarkdown ?? "",
    customExplanation:
      q.customExplanation ?? q.bankQuestion?.explanationMarkdown ?? null,
    difficulty: q.difficulty,
    points: q.points,
    options: (q.bankQuestion ? q.bankQuestion.options : q.options).map((o) => ({
      optionKey: o.optionKey,
      contentText: o.contentText,
      isCorrect: o.isCorrect,
    })),
  }));
}

export function toQuizAttemptDetailDto(
  attempt: QuizAttemptWithFullRecord,
  xpNote: string | null = null,
): QuizAttemptDetailDto {
  const isInProgress = attempt.status === "IN_PROGRESS";
  const isSubmitted = attempt.status === "SUBMITTED";

  // Kiểm tra quy tắc show_answers_after_due (lc-quiz-teacher): trước hạn chỉ trả điểm, ẩn đáp án
  const now = new Date();
  const hideAnswersUntilDue = Boolean(
    attempt.assignment?.showAnswersAfterDue &&
      attempt.assignment.dueAt &&
      now.getTime() < attempt.assignment.dueAt.getTime(),
  );

  const answerByQuestionId = new Map(
    attempt.answers.map((a) => [a.quizQuestionId, a]),
  );

  let review: QuizAttemptReviewItemDto[] | null = null;
  if (isSubmitted && !hideAnswersUntilDue) {
    review = attempt.quiz.questions.map((q) => {
      const sourceOptions = q.bankQuestion ? q.bankQuestion.options : q.options;
      const correctOpt = sourceOptions.find((o) => o.isCorrect);
      const ans = answerByQuestionId.get(q.id);
      return {
        quizQuestionId: q.id,
        orderIndex: q.orderIndex,
        promptMarkdown: q.bankQuestion
          ? q.bankQuestion.promptMarkdown
          : (q.customPrompt ?? ""),
        difficulty: q.difficulty,
        points: q.points,
        selectedOptionKey: ans?.selectedOptionKey ?? null,
        correctOptionKey: correctOpt?.optionKey ?? "A",
        isCorrect: ans?.isCorrect ?? false,
        explanationMarkdown: q.bankQuestion
          ? q.bankQuestion.explanationMarkdown
          : q.customExplanation,
        options: sourceOptions.map((o) => ({
          optionKey: o.optionKey,
          contentText: o.contentText,
          isCorrect: o.isCorrect,
        })),
      };
    });
  }

  let playQuestions: QuizPlayQuestionDto[] | null = null;
  if (isInProgress) {
    const rawQuestions = attempt.quiz.questions.map((q) => toPlayQuestionDto(q));
    const orderedQuestions = attempt.assignment?.shuffleQuestions
      ? deterministicShuffleItems(rawQuestions, `${attempt.id}:questions`).map(
          (q, idx) => ({ ...q, orderIndex: idx + 1 }),
        )
      : rawQuestions;
    playQuestions = attempt.assignment?.shuffleOptions
      ? orderedQuestions.map((q) => ({
          ...q,
          options: deterministicShuffleItems(
            q.options,
            `${attempt.id}:${q.id}:options`,
          ),
        }))
      : orderedQuestions;
  }

  return {
    attemptId: attempt.id,
    quizId: attempt.quizId,
    assignmentId: attempt.assignmentId ?? null,
    quizTitle: attempt.quiz.title,
    quizSource: attempt.quiz.quizSource,
    gradeName: attempt.quiz.grade.name,
    status: attempt.status,
    totalQuestions: attempt.totalQuestions,
    correctCount: isSubmitted ? attempt.correctCount : 0,
    score10: isSubmitted ? Number(attempt.score10) : 0,
    xpAwarded: isSubmitted ? attempt.xpAwarded : 0,
    xpNote,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: attempt.expiresAt.toISOString(),
    submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
    answersHiddenUntilDueAt:
      isSubmitted && hideAnswersUntilDue && attempt.assignment?.dueAt
        ? attempt.assignment.dueAt.toISOString()
        : null,
    // Chỉ trả câu hỏi chưa lộ đáp án khi IN_PROGRESS
    questions: playQuestions,
    // Chỉ trả đáp án & giải thích sau khi SUBMITTED và không bị khóa trước hạn (Bất biến 1)
    review,
  };
}

export function toQuizAttemptSummaryDto(
  attempt: Prisma.QuizAttemptGetPayload<{
    include: {
      quiz: {
        select: {
          title: true;
          quizSource: true;
          grade: { select: { name: true } };
        };
      };
    };
  }>,
): QuizAttemptSummaryDto {
  return {
    attemptId: attempt.id,
    quizId: attempt.quizId,
    quizTitle: attempt.quiz.title,
    quizSource: attempt.quiz.quizSource,
    gradeName: attempt.quiz.grade.name,
    status: attempt.status,
    correctCount: attempt.correctCount,
    totalQuestions: attempt.totalQuestions,
    score10: Number(attempt.score10),
    xpAwarded: attempt.xpAwarded,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: attempt.expiresAt.toISOString(),
    submittedAt: attempt.submittedAt ? attempt.submittedAt.toISOString() : null,
  };
}

export function toAdminBankQuestionDto(
  row: AdminBankQuestionRecord,
  usedInAttemptsCount: number,
): AdminBankQuestionDto {
  return {
    id: row.id,
    gradeId: row.gradeId,
    gradeCode: row.grade.code,
    gradeName: row.grade.name,
    topicId: row.topicId,
    topicTitle: row.topic.title,
    difficulty: row.difficulty,
    accessTier: row.accessTier,
    promptMarkdown: row.promptMarkdown,
    explanationMarkdown: row.explanationMarkdown,
    isApproved: row.isApproved,
    isActive: row.isActive,
    supersededById: row.supersededById,
    createdBy: row.createdBy,
    creatorDisplayName: row.creator.displayName,
    usedInAttemptsCount,
    isImmutableDueToAttempts: usedInAttemptsCount > 0,
    createdAt: row.createdAt.toISOString(),
    options: row.options.map((o) => ({
      id: o.id,
      optionKey: o.optionKey,
      contentText: o.contentText,
      isCorrect: o.isCorrect,
      sortOrder: o.sortOrder,
    })),
  };
}

export function toAdminPendingPublicQuizDto(
  quiz: Prisma.QuizGetPayload<{
    include: {
      grade: { select: { name: true } };
      creator: { select: { displayName: true } };
      questions: {
        orderBy: { orderIndex: "asc" };
        include: {
          options: { orderBy: { sortOrder: "asc" } };
          bankQuestion: {
            include: {
              options: { orderBy: { sortOrder: "asc" } };
            };
          };
        };
      };
    };
  }>,
): AdminPendingPublicQuizDto {
  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description,
    gradeName: quiz.grade.name,
    creatorId: quiz.creatorId,
    creatorDisplayName: quiz.creator.displayName,
    questionCount: quiz.questionCount,
    status: quiz.status,
    visibility: quiz.visibility,
    createdAt: quiz.createdAt.toISOString(),
    questions: toEditableQuestionsDto(quiz.questions),
  };
}

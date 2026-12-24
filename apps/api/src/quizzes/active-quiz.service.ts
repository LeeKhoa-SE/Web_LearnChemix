import { Injectable } from "@nestjs/common";
import type { ActiveQuizAttemptSummaryDto } from "@learnchemix/api-contracts";
import { QuizAttemptStatus } from "@prisma/client";
import { PrismaService } from "../database/database.module";

/**
 * Dịch vụ dùng chung kiểm tra lượt làm Quiz đang mở (QD-06, QD-07, Bất biến 3).
 * Khai thác partial index `idx_quiz_attempts_active_user` (< 1ms) cho ActiveGameGuard.
 */
@Injectable()
export class ActiveQuizService {
  constructor(private readonly prisma: PrismaService) {}

  async expireStaleAttemptsForUser(userId: string): Promise<number> {
    const now = new Date();
    const res = await this.prisma.quizAttempt.updateMany({
      where: {
        userId,
        status: QuizAttemptStatus.IN_PROGRESS,
        expiresAt: { lte: now },
      },
      data: {
        status: QuizAttemptStatus.TIMED_OUT,
      },
    });
    return res.count;
  }

  async findActiveAttemptForUser(
    userId: string,
  ): Promise<ActiveQuizAttemptSummaryDto | null> {
    await this.expireStaleAttemptsForUser(userId);

    const now = new Date();
    const attempt = await this.prisma.quizAttempt.findFirst({
      where: {
        userId,
        status: QuizAttemptStatus.IN_PROGRESS,
        expiresAt: { gt: now },
      },
      orderBy: { startedAt: "desc" },
      include: {
        quiz: {
          select: {
            title: true,
          },
        },
      },
    });

    if (!attempt) {
      return null;
    }

    return {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      quizTitle: attempt.quiz.title,
      totalQuestions: attempt.totalQuestions,
      startedAt: attempt.startedAt.toISOString(),
      expiresAt: attempt.expiresAt.toISOString(),
    };
  }

  async hasActiveQuizAttempt(userId: string): Promise<boolean> {
    const now = new Date();
    const active = await this.prisma.quizAttempt.findFirst({
      where: {
        userId,
        status: QuizAttemptStatus.IN_PROGRESS,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });
    return active !== null;
  }
}

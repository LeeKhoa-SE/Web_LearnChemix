import { Injectable } from "@nestjs/common";
import { DEFAULT_FREE_QUIZ_LIMITS } from "@learnchemix/shared-validation";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { MonetizationService } from "../monetization/monetization.service";

export interface QuizEntitlementLimits {
  planCode: "FREE" | "STUDENT_PREMIUM" | "TEACHER_PRO";
  maxRandomQuizzesPerWeek: number; // -1 = không giới hạn
  maxQuestionsPerRandomQuiz: number; // -1 = không giới hạn
  maxCustomQuizzesTotal: number; // -1 = không giới hạn
  maxQuestionsPerCustomQuiz: number;
  canUseHighDifficultyQuiz: boolean;
}

export const QUIZ_ENTITLEMENT_PORT = Symbol("QUIZ_ENTITLEMENT_PORT");

/**
 * Cổng đọc quyền lợi gói Quiz từ `subscription_plans` + `user_subscriptions` (QD-21).
 */
export interface QuizEntitlementPort {
  resolveLimitsForUser(user: AuthenticatedUser): Promise<QuizEntitlementLimits>;
}

@Injectable()
export class DatabaseQuizEntitlementAdapter implements QuizEntitlementPort {
  constructor(private readonly monetizationService: MonetizationService) {}

  async resolveLimitsForUser(
    user: AuthenticatedUser,
  ): Promise<QuizEntitlementLimits> {
    // Quản trị nội dung / Super Admin không bị chặn khi kiểm thử ngân hàng câu hỏi
    const isAdminContentStaff = user.roles.some(
      (role) => role === "SUPER_ADMIN" || role === "CONTENT_EDITOR",
    );
    if (isAdminContentStaff) {
      return {
        planCode: "TEACHER_PRO",
        maxRandomQuizzesPerWeek: -1,
        maxQuestionsPerRandomQuiz: 50,
        maxCustomQuizzesTotal: -1,
        maxQuestionsPerCustomQuiz: 50,
        canUseHighDifficultyQuiz: true,
      };
    }

    const { plan } = await this.monetizationService.getEffectivePlanForUser(
      user.userId,
    );

    return {
      planCode: plan.code,
      maxRandomQuizzesPerWeek: plan.maxRandomQuizzesPerWeek,
      maxQuestionsPerRandomQuiz: plan.maxQuestionsPerRandomQuiz,
      maxCustomQuizzesTotal: plan.maxCustomQuizzesTotal,
      maxQuestionsPerCustomQuiz: plan.maxQuestionsPerCustomQuiz,
      canUseHighDifficultyQuiz: plan.canUseHighDifficultyQuiz,
    };
  }
}

@Injectable()
export class DefaultFreeEntitlementAdapter implements QuizEntitlementPort {
  async resolveLimitsForUser(
    user: AuthenticatedUser,
  ): Promise<QuizEntitlementLimits> {
    const isAdminContentStaff = user.roles.some(
      (role) => role === "SUPER_ADMIN" || role === "CONTENT_EDITOR",
    );
    if (isAdminContentStaff) {
      return {
        planCode: "TEACHER_PRO",
        maxRandomQuizzesPerWeek: -1,
        maxQuestionsPerRandomQuiz: 50,
        maxCustomQuizzesTotal: -1,
        maxQuestionsPerCustomQuiz: 50,
        canUseHighDifficultyQuiz: true,
      };
    }

    return {
      planCode: DEFAULT_FREE_QUIZ_LIMITS.planCode,
      maxRandomQuizzesPerWeek: DEFAULT_FREE_QUIZ_LIMITS.maxRandomQuizzesPerWeek,
      maxQuestionsPerRandomQuiz:
        DEFAULT_FREE_QUIZ_LIMITS.maxQuestionsPerRandomQuiz,
      maxCustomQuizzesTotal: DEFAULT_FREE_QUIZ_LIMITS.maxCustomQuizzesTotal,
      maxQuestionsPerCustomQuiz:
        DEFAULT_FREE_QUIZ_LIMITS.maxQuestionsPerCustomQuiz,
      canUseHighDifficultyQuiz:
        DEFAULT_FREE_QUIZ_LIMITS.canUseHighDifficultyQuiz,
    };
  }
}

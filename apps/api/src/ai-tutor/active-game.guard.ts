import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { AiBlockReason, AiMessageSenderRole } from "@prisma/client";
import type { RequestWithId } from "../common/types/request-with-id";
import { PrismaService } from "../database/database.module";
import { ActiveGameService } from "../games/active-game.service";
import { ActiveQuizService } from "../quizzes/active-quiz.service";

/**
 * ActiveGameGuard (Bất biến 3, QD-06, QD-07, lc-ai-tutor):
 * Chặn tuyệt đối POST /api/ai-tutor/chat khi học sinh có phiên game IN_PROGRESS
 * HOẶC lượt làm bài Quiz IN_PROGRESS còn hiệu lực (expires_at > NOW()).
 * Khi bị chặn: ghi nhận was_blocked = true và KHÔNG gọi LLM.
 */
@Injectable()
export class ActiveGameGuard implements CanActivate {
  constructor(
    private readonly activeGameService: ActiveGameService,
    private readonly activeQuizService: ActiveQuizService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithId>();
    const user = req.user;
    if (!user) {
      return false;
    }

    const [activeSession, activeQuizAttempt] = await Promise.all([
      this.activeGameService.findActiveSessionForUser(user.userId),
      this.activeQuizService.findActiveAttemptForUser(user.userId),
    ]);

    if (!activeSession && !activeQuizAttempt) {
      return true;
    }

    const blockReason = activeQuizAttempt
      ? AiBlockReason.ACTIVE_QUIZ_ATTEMPT
      : AiBlockReason.ACTIVE_GAME_SESSION;

    const systemLogContent = activeQuizAttempt
      ? "Yêu cầu hỏi Trợ lý AI bị chặn vì tài khoản đang có lượt làm bài Quiz chưa kết thúc."
      : "Yêu cầu hỏi Trợ lý AI bị chặn vì tài khoản đang có phiên chơi mô phỏng chưa kết thúc.";

    // Ghi nhận lượt bị chặn vào ai_messages nếu có conversationId thuộc chính user (hoặc tạo log hội thoại hệ thống)
    const rawBody = req.body as Record<string, unknown> | undefined;
    const convId =
      typeof rawBody?.["conversationId"] === "string"
        ? rawBody["conversationId"]
        : null;

    if (convId) {
      const owned = await this.prisma.aiConversation.findFirst({
        where: { id: convId, userId: user.userId },
        select: { id: true },
      });
      if (owned) {
        await this.prisma.aiMessage.create({
          data: {
            conversationId: owned.id,
            senderRole: AiMessageSenderRole.SYSTEM,
            content: systemLogContent,
            wasBlocked: true,
            blockReason,
          },
        });
      }
    } else {
      const latest = await this.prisma.aiConversation.findFirst({
        where: { userId: user.userId },
        orderBy: { updatedAt: "desc" },
        select: { id: true },
      });
      const targetConvId =
        latest?.id ??
        (
          await this.prisma.aiConversation.create({
            data: {
              userId: user.userId,
              title: activeQuizAttempt
                ? "Thông báo khóa AI khi làm Quiz"
                : "Thông báo khóa AI khi chơi",
            },
            select: { id: true },
          })
        ).id;

      await this.prisma.aiMessage.create({
        data: {
          conversationId: targetConvId,
          senderRole: AiMessageSenderRole.SYSTEM,
          content: systemLogContent,
          wasBlocked: true,
          blockReason,
        },
      });
    }

    if (activeQuizAttempt) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.AI_LOCKED_DURING_ACTIVITY,
        message: `Trợ lý Hóa học AI đang tạm khóa vì bạn đang làm bài Quiz "${activeQuizAttempt.quizTitle}" (${activeQuizAttempt.totalQuestions} câu). Hãy nộp bài hoặc kết thúc bài Quiz để mở khóa AI.`,
      });
    }

    throw new ForbiddenException({
      code: API_ERROR_CODES.AI_LOCKED_DURING_ACTIVITY,
      message: `Trợ lý Hóa học AI đang tạm khóa vì bạn có phiên chơi "${activeSession!.levelTitle}" đang diễn ra (Bước ${activeSession!.currentStepOrder}/${activeSession!.totalSteps}). Hãy hoàn thành hoặc bỏ dở phiên chơi để mở khóa AI.`,
    });
  }
}

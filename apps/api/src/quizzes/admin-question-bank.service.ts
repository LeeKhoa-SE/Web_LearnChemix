import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdminBankQuestionDto,
  AdminPendingPublicQuizDto,
  AdminUpdateBankQuestionResultDto,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type AdminApproveBankQuestionRequest,
  type AdminCreateBankQuestionRequest,
  type AdminModeratePublicQuizRequest,
  type AdminQuestionBankQuery,
  type AdminUpdateBankQuestionRequest,
  type PaginationQuery,
} from "@learnchemix/shared-validation";
import {
  AccessTier,
  AdminAuditActionCode,
  Prisma,
  QuestionDifficulty,
  QuizStatus,
  QuizVisibility,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import {
  toAdminBankQuestionDto,
  toAdminPendingPublicQuizDto,
} from "./quizzes.mapper";

const ADMIN_BANK_INCLUDE = {
  grade: { select: { code: true, name: true } },
  topic: { select: { title: true } },
  creator: { select: { displayName: true } },
  options: { orderBy: { sortOrder: "asc" as const } },
} as const;

@Injectable()
export class AdminQuestionBankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async listBankQuestions(
    query: AdminQuestionBankQuery,
  ): Promise<ApiSuccessResponse<AdminBankQuestionDto[]>> {
    const where: Prisma.QuestionBankWhereInput = {};
    if (query.gradeId) where.gradeId = query.gradeId;
    if (query.topicId) where.topicId = query.topicId;
    if (query.difficulty) {
      where.difficulty = query.difficulty as QuestionDifficulty;
    }
    if (query.accessTier) {
      where.accessTier = query.accessTier as AccessTier;
    }
    if (query.isApproved !== undefined) where.isApproved = query.isApproved;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { promptMarkdown: { contains: query.search, mode: "insensitive" } },
        { explanationMarkdown: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.questionBank.count({ where }),
      this.prisma.questionBank.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
        include: ADMIN_BANK_INCLUDE,
      }),
    ]);

    const usageMap = await this.countAttemptsPerBankQuestion(
      rows.map((r) => r.id),
    );

    return {
      data: rows.map((row) =>
        toAdminBankQuestionDto(row, usageMap.get(row.id) ?? 0),
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getBankQuestionDetail(id: string): Promise<AdminBankQuestionDto> {
    const row = await this.prisma.questionBank.findUnique({
      where: { id },
      include: ADMIN_BANK_INCLUDE,
    });
    if (!row) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy câu hỏi trong ngân hàng.",
      });
    }
    const usageMap = await this.countAttemptsPerBankQuestion([row.id]);
    return toAdminBankQuestionDto(row, usageMap.get(row.id) ?? 0);
  }

  async createBankQuestion(
    actor: AuthenticatedUser,
    body: AdminCreateBankQuestionRequest,
  ): Promise<AdminBankQuestionDto> {
    await this.assertGradeAndTopicMatch(body.gradeId, body.topicId);

    // Câu mức HIGH_APPLICATION luôn gắn PREMIUM theo lc-quiz-teacher & QD-21
    const effectiveAccessTier =
      body.difficulty === "HIGH_APPLICATION"
        ? AccessTier.PREMIUM
        : (body.accessTier as AccessTier);

    const created = await this.prisma.questionBank.create({
      data: {
        gradeId: body.gradeId,
        topicId: body.topicId,
        difficulty: body.difficulty as QuestionDifficulty,
        accessTier: effectiveAccessTier,
        promptMarkdown: body.promptMarkdown,
        explanationMarkdown: body.explanationMarkdown,
        isApproved: false,
        isActive: true,
        createdBy: actor.userId,
        options: {
          create: body.options.map((opt, idx) => ({
            optionKey: opt.optionKey,
            contentText: opt.contentText,
            isCorrect: opt.isCorrect,
            sortOrder: idx + 1,
          })),
        },
      },
      include: ADMIN_BANK_INCLUDE,
    });

    return toAdminBankQuestionDto(created, 0);
  }

  /**
   * Cập nhật câu hỏi trong ngân hàng tuân thủ tuyệt đối bất biến QD-13:
   * - Nếu câu hỏi CHƯA có lượt làm bài nào -> cập nhật trực tiếp.
   * - Nếu câu hỏi ĐÃ có lượt làm bài -> KHÔNG sửa đè bản cũ; tạo bản mới,
   *   đánh dấu bản cũ `is_active = false` + `superseded_by_id = newId`, và ghi audit log!
   */
  async updateBankQuestion(
    actor: AuthenticatedUser,
    id: string,
    body: AdminUpdateBankQuestionRequest,
    ipAddress: string | null,
  ): Promise<AdminUpdateBankQuestionResultDto> {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM question_bank WHERE id = ${id}::uuid FOR UPDATE`;

      const existing = await tx.questionBank.findUnique({
        where: { id },
        include: {
          options: { orderBy: { sortOrder: "asc" } },
        },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy câu hỏi trong ngân hàng.",
        });
      }

      const nextGradeId = body.gradeId ?? existing.gradeId;
      const nextTopicId = body.topicId ?? existing.topicId;
      await this.assertGradeAndTopicMatch(nextGradeId, nextTopicId, tx);

      const nextDifficulty =
        (body.difficulty as QuestionDifficulty | undefined) ??
        existing.difficulty;
      const requestedTier =
        (body.accessTier as AccessTier | undefined) ?? existing.accessTier;
      const nextAccessTier =
        nextDifficulty === QuestionDifficulty.HIGH_APPLICATION
          ? AccessTier.PREMIUM
          : requestedTier;
      const nextPrompt = body.promptMarkdown ?? existing.promptMarkdown;
      const nextExplanation =
        body.explanationMarkdown ?? existing.explanationMarkdown;
      const nextOptions = body.options
        ? body.options.map((opt, idx) => ({
            optionKey: opt.optionKey,
            contentText: opt.contentText,
            isCorrect: opt.isCorrect,
            sortOrder: idx + 1,
          }))
        : existing.options.map((opt) => ({
            optionKey: opt.optionKey,
            contentText: opt.contentText,
            isCorrect: opt.isCorrect,
            sortOrder: opt.sortOrder,
          }));

      const usedAttempts = await tx.quizAttempt.count({
        where: {
          quiz: {
            questions: {
              some: { bankQuestionId: id },
            },
          },
        },
      });

      if (usedAttempts > 0) {
        // BẤT BIẾN QD-13: tạo bản mới, khóa bản cũ is_active = false và nối superseded_by_id
        const newQuestion = await tx.questionBank.create({
          data: {
            gradeId: nextGradeId,
            topicId: nextTopicId,
            difficulty: nextDifficulty,
            accessTier: nextAccessTier,
            promptMarkdown: nextPrompt,
            explanationMarkdown: nextExplanation,
            isApproved: body.autoApproveSuperseded ?? existing.isApproved,
            isActive: true,
            createdBy: actor.userId,
            options: {
              create: nextOptions,
            },
          },
          select: { id: true },
        });

        await tx.questionBank.update({
          where: { id },
          data: {
            isActive: false,
            supersededById: newQuestion.id,
          },
        });

        await this.auditLogService.record(
          {
            adminUserId: actor.userId,
            actionCode: AdminAuditActionCode.SUPERSEDE_QUESTION_BANK,
            entityType: "question_bank",
            entityId: id,
            beforeSnapshot: {
              id: existing.id,
              isActive: existing.isActive,
              isApproved: existing.isApproved,
              usedAttempts,
            },
            afterSnapshot: {
              oldQuestionId: existing.id,
              oldIsActive: false,
              supersededById: newQuestion.id,
              newIsApproved: body.autoApproveSuperseded ?? existing.isApproved,
            },
            ipAddress,
          },
          tx,
        );

        return {
          targetId: newQuestion.id,
          supersededOldQuestionId: existing.id,
        };
      }

      // Chưa có lượt làm bài -> được phép cập nhật trực tiếp
      await tx.questionBank.update({
        where: { id },
        data: {
          gradeId: nextGradeId,
          topicId: nextTopicId,
          difficulty: nextDifficulty,
          accessTier: nextAccessTier,
          promptMarkdown: nextPrompt,
          explanationMarkdown: nextExplanation,
        },
      });

      if (body.options) {
        await tx.questionBankOption.deleteMany({
          where: { bankQuestionId: id },
        });
        await tx.questionBankOption.createMany({
          data: nextOptions.map((o) => ({
            bankQuestionId: id,
            optionKey: o.optionKey,
            contentText: o.contentText,
            isCorrect: o.isCorrect,
            sortOrder: o.sortOrder,
          })),
        });
      }

      return {
        targetId: id,
        supersededOldQuestionId: null,
      };
    });

    const loaded = await this.getBankQuestionDetail(result.targetId);
    return {
      question: loaded,
      supersededOldQuestionId: result.supersededOldQuestionId,
    };
  }

  async approveBankQuestion(
    actor: AuthenticatedUser,
    id: string,
    body: AdminApproveBankQuestionRequest,
    ipAddress: string | null,
  ): Promise<AdminBankQuestionDto> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.questionBank.findUnique({
        where: { id },
        include: { options: true },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy câu hỏi trong ngân hàng.",
        });
      }

      if (body.isApproved) {
        if (!existing.isActive) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message: "Không thể duyệt câu hỏi đã ngừng hoạt động (is_active = false).",
          });
        }
        const correctCount = existing.options.filter((o) => o.isCorrect).length;
        if (existing.options.length !== 4 || correctCount !== 1) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message:
              "Câu hỏi phải có đúng 4 đáp án A/B/C/D và đúng 1 đáp án đúng trước khi duyệt.",
          });
        }
      }

      await tx.questionBank.update({
        where: { id },
        data: { isApproved: body.isApproved },
      });

      await this.auditLogService.record(
        {
          adminUserId: actor.userId,
          actionCode: AdminAuditActionCode.APPROVE_QUESTION_BANK,
          entityType: "question_bank",
          entityId: id,
          beforeSnapshot: { isApproved: existing.isApproved },
          afterSnapshot: { isApproved: body.isApproved },
          ipAddress,
        },
        tx,
      );
    });

    return this.getBankQuestionDetail(id);
  }

  async deactivateBankQuestion(
    actor: AuthenticatedUser,
    id: string,
    ipAddress: string | null,
  ): Promise<AdminBankQuestionDto> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.questionBank.findUnique({
        where: { id },
        select: { id: true, isActive: true, isApproved: true },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy câu hỏi trong ngân hàng.",
        });
      }

      await tx.questionBank.update({
        where: { id },
        data: { isActive: false },
      });

      await this.auditLogService.record(
        {
          adminUserId: actor.userId,
          actionCode: AdminAuditActionCode.DEACTIVATE_QUESTION_BANK,
          entityType: "question_bank",
          entityId: id,
          beforeSnapshot: { isActive: existing.isActive },
          afterSnapshot: { isActive: false },
          ipAddress,
        },
        tx,
      );
    });

    return this.getBankQuestionDetail(id);
  }

  async listPendingPublicQuizzes(
    query: PaginationQuery,
  ): Promise<ApiSuccessResponse<AdminPendingPublicQuizDto[]>> {
    const where: Prisma.QuizWhereInput = {
      visibility: QuizVisibility.PUBLIC,
      status: QuizStatus.IN_REVIEW,
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      this.prisma.quiz.count({ where }),
      this.prisma.quiz.findMany({
        where,
        orderBy: { createdAt: "asc" },
        skip,
        take: query.limit,
        include: {
          grade: { select: { name: true } },
          creator: { select: { displayName: true } },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: {
              options: { orderBy: { sortOrder: "asc" } },
              bankQuestion: {
                include: {
                  options: { orderBy: { sortOrder: "asc" } },
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      data: rows.map((row) => toAdminPendingPublicQuizDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async moderatePublicQuiz(
    actor: AuthenticatedUser,
    quizId: string,
    body: AdminModeratePublicQuizRequest,
    ipAddress: string | null,
  ): Promise<{ quizId: string; status: QuizStatus; visibility: QuizVisibility }> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.quiz.findUnique({
        where: { id: quizId },
        select: {
          id: true,
          title: true,
          status: true,
          visibility: true,
        },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy bộ Quiz cần kiểm duyệt.",
        });
      }

      const nextStatus =
        body.decision === "APPROVE" ? QuizStatus.PUBLISHED : QuizStatus.DRAFT;
      const nextVisibility =
        body.decision === "APPROVE"
          ? QuizVisibility.PUBLIC
          : QuizVisibility.PRIVATE;

      await tx.quiz.update({
        where: { id: quizId },
        data: {
          status: nextStatus,
          visibility: nextVisibility,
        },
      });

      await this.auditLogService.record(
        {
          adminUserId: actor.userId,
          actionCode: AdminAuditActionCode.MODERATE_PUBLIC_QUIZ,
          entityType: "quizzes",
          entityId: quizId,
          beforeSnapshot: {
            status: existing.status,
            visibility: existing.visibility,
          },
          afterSnapshot: {
            decision: body.decision,
            status: nextStatus,
            visibility: nextVisibility,
            note: body.note ?? null,
          },
          ipAddress,
        },
        tx,
      );

      return {
        quizId,
        status: nextStatus,
        visibility: nextVisibility,
      };
    });
  }

  private async assertGradeAndTopicMatch(
    gradeId: string,
    topicId: string,
    client: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const topic = await client.topic.findUnique({
      where: { id: topicId },
      select: { id: true, gradeId: true },
    });
    if (!topic) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Chuyên đề không tồn tại.",
      });
    }
    if (topic.gradeId !== gradeId) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Chuyên đề được chọn không thuộc khối lớp tương ứng.",
      });
    }
  }

  private async countAttemptsPerBankQuestion(
    ids: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (ids.length === 0) return map;

    const rows = await this.prisma.$queryRaw<
      Array<{ bank_question_id: string; attempt_count: bigint }>
    >`
      SELECT qq.bank_question_id, COUNT(DISTINCT qa.id) AS attempt_count
      FROM quiz_questions qq
      INNER JOIN quiz_attempts qa ON qa.quiz_id = qq.quiz_id
      WHERE qq.bank_question_id = ANY(${ids}::uuid[])
      GROUP BY qq.bank_question_id
    `;

    for (const row of rows) {
      map.set(row.bank_question_id, Number(row.attempt_count));
    }
    return map;
  }
}

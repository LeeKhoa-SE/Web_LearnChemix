import { randomUUID } from "node:crypto";
import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type {
  PublicHighlightGradeDto,
  PublicHighlightsDto,
  SupportContactResponseDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type SupportContactCategory,
  type SupportContactRequest,
} from "@learnchemix/shared-validation";
import {
  ExperimentStatus,
  GameLevelStatus,
  LessonStatus,
} from "@prisma/client";
import { PrismaService } from "../database/database.module";
import { EmailService } from "../email/email.module";

const CATEGORY_DEFAULT_SUBJECTS: Record<SupportContactCategory, string> = {
  ACCOUNT: "Hỗ trợ tài khoản & Đăng nhập",
  LESSON_CONTENT: "Góp ý bài học & Thí nghiệm",
  GAME_XP: "Hỏi đáp Trò chơi & Điểm XP",
  SAFETY_REPORT: "Báo cáo nội dung hoặc an toàn học sinh",
  PRIVACY_DATA: "Yêu cầu quyền riêng tư & Dữ liệu cá nhân",
  OTHER: "Yêu cầu hỗ trợ chung",
};

@Injectable()
export class PublicSupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {}

  /**
   * Thống kê công khai thật từ DB (0 bịa số liệu, chỉ đếm nội dung PUBLISHED, 0 PII).
   */
  async getPublicHighlights(): Promise<PublicHighlightsDto> {
    const [
      publishedLessons,
      publishedExperiments,
      publishedGameLevels,
      grades,
      topics,
    ] = await Promise.all([
      this.prisma.lesson.count({ where: { status: LessonStatus.PUBLISHED } }),
      this.prisma.experiment.count({
        where: { status: ExperimentStatus.PUBLISHED },
      }),
      this.prisma.gameLevel.count({
        where: { status: GameLevelStatus.PUBLISHED },
      }),
      this.prisma.grade.findMany({
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          code: true,
          name: true,
          sortOrder: true,
        },
      }),
      this.prisma.topic.findMany({
        where: { isActive: true },
        orderBy: [{ grade: { sortOrder: "asc" } }, { sortOrder: "asc" }],
        select: {
          id: true,
          gradeId: true,
          slug: true,
          title: true,
          description: true,
          grade: {
            select: { code: true, name: true },
          },
          _count: {
            select: {
              lessons: { where: { status: LessonStatus.PUBLISHED } },
              experiments: { where: { status: ExperimentStatus.PUBLISHED } },
              gameLevels: { where: { status: GameLevelStatus.PUBLISHED } },
            },
          },
        },
      }),
    ]);

    const topicsByGrade = new Map<string, PublicHighlightGradeDto["topics"]>();
    for (const topic of topics) {
      const publishedTotal =
        topic._count.lessons +
        topic._count.experiments +
        topic._count.gameLevels;
      if (publishedTotal === 0) {
        continue;
      }
      const list = topicsByGrade.get(topic.gradeId) ?? [];
      list.push({
        id: topic.id,
        gradeId: topic.gradeId,
        gradeCode: topic.grade.code,
        gradeName: topic.grade.name,
        slug: topic.slug,
        title: topic.title,
        description: topic.description,
        publishedLessonCount: topic._count.lessons,
        publishedExperimentCount: topic._count.experiments,
        publishedGameLevelCount: topic._count.gameLevels,
      });
      topicsByGrade.set(topic.gradeId, list);
    }

    return {
      counts: {
        publishedLessons,
        publishedExperiments,
        publishedGameLevels,
        gradesCovered: grades.length,
      },
      grades: grades.map((g) => ({
        id: g.id,
        code: g.code,
        name: g.name,
        displayOrder: g.sortOrder,
        topics: topicsByGrade.get(g.id) ?? [],
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Gửi yêu cầu hỗ trợ qua Email (Lát 1.7 theo ROADMAP.md; bảng support_tickets thuộc GĐ3).
   */
  async submitSupportContact(
    body: SupportContactRequest,
  ): Promise<SupportContactResponseDto> {
    const referenceId = `SUP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const submittedAt = new Date().toISOString();
    const subject =
      body.subject && body.subject.trim().length > 0
        ? body.subject.trim()
        : CATEGORY_DEFAULT_SUBJECTS[body.category];

    try {
      const deliveryMode = await this.emailService.sendSupportContact({
        referenceId,
        category: body.category,
        replyEmail: body.replyEmail,
        subject,
        message: body.message,
        submittedAtIso: submittedAt,
      });

      return {
        accepted: true,
        referenceId,
        category: body.category,
        deliveryMode,
        submittedAt,
      };
    } catch {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message:
          "Hệ thống email hỗ trợ đang tạm bận. Vui lòng thử lại sau ít phút.",
      });
    }
  }
}

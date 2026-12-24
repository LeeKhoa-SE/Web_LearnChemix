import { BadRequestException, Injectable } from "@nestjs/common";
import type { GradeDto, TopicDto } from "@learnchemix/api-contracts";
import { API_ERROR_CODES, type TopicsQuery } from "@learnchemix/shared-validation";
import { LessonStatus } from "@prisma/client";
import { PrismaService } from "../database/database.module";

@Injectable()
export class CurriculumService {
  constructor(private readonly prisma: PrismaService) {}

  async listGrades(): Promise<GradeDto[]> {
    const grades = await this.prisma.grade.findMany({
      orderBy: { sortOrder: "asc" },
    });

    return grades.map((grade) => ({
      id: grade.id,
      code: grade.code,
      name: grade.name,
      level: grade.level,
      sortOrder: grade.sortOrder,
    }));
  }

  async listActiveTopics(query: TopicsQuery): Promise<TopicDto[]> {
    const topics = await this.prisma.topic.findMany({
      where: {
        isActive: true,
        ...(query.gradeId ? { gradeId: query.gradeId } : {}),
        ...(query.gradeCode ? { grade: { code: query.gradeCode } } : {}),
      },
      include: {
        grade: true,
        _count: {
          select: {
            lessons: {
              where: { status: LessonStatus.PUBLISHED },
            },
          },
        },
      },
      orderBy: [{ grade: { sortOrder: "asc" } }, { sortOrder: "asc" }],
    });

    return topics.map((topic) => ({
      id: topic.id,
      gradeId: topic.gradeId,
      gradeCode: topic.grade.code,
      gradeName: topic.grade.name,
      slug: topic.slug,
      title: topic.title,
      description: topic.description,
      moleculeIconCode: topic.moleculeIconCode,
      sortOrder: topic.sortOrder,
      isActive: topic.isActive,
      publishedLessonCount: topic._count.lessons,
    }));
  }

  async ensureGradeExists(gradeId: string): Promise<void> {
    const found = await this.prisma.grade.findUnique({
      where: { id: gradeId },
      select: { id: true },
    });
    if (!found) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Khối lớp được chọn không tồn tại trong hệ thống.",
        details: [{ field: "gradeId", issue: "Khối lớp không hợp lệ" }],
      });
    }
  }

  async ensureGradesExist(gradeIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(gradeIds));
    if (uniqueIds.length === 0) {
      return;
    }
    const foundCount = await this.prisma.grade.count({
      where: { id: { in: uniqueIds } },
    });
    if (foundCount !== uniqueIds.length) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Danh sách khối lớp giảng dạy chứa mã không hợp lệ.",
        details: [{ field: "teachingGradeIds", issue: "Có khối lớp không tồn tại" }],
      });
    }
  }
}

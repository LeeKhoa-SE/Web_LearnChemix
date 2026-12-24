import { Injectable, NotFoundException } from "@nestjs/common";
import type {
  TeacherOverviewDto,
  TeacherProfileDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  teachingGradeIdsJsonSchema,
  type UpsertTeacherProfileRequest,
} from "@learnchemix/shared-validation";
import {
  AssignmentStatus,
  StudyGroupStatus,
  TeacherVerificationStatus,
} from "@prisma/client";
import { CurriculumService } from "../curriculum/curriculum.service";
import { PrismaService } from "../database/database.module";
import {
  parseTeachingGradeIds,
  toTeacherProfileDto,
} from "../users/users.mapper";

@Injectable()
export class TeachersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly curriculumService: CurriculumService,
  ) {}

  async getMyProfile(userId: string): Promise<TeacherProfileDto | null> {
    const profile = await this.prisma.teacherProfile.findUnique({
      where: { userId },
    });
    return toTeacherProfileDto(profile);
  }

  async upsertMyProfile(
    userId: string,
    input: UpsertTeacherProfileRequest,
  ): Promise<TeacherProfileDto> {
    const validatedGrades = teachingGradeIdsJsonSchema.parse(
      input.teachingGradeIds,
    );
    await this.curriculumService.ensureGradesExist(validatedGrades);

    const existing = await this.prisma.teacherProfile.findUnique({
      where: { userId },
      select: { verificationStatus: true, schoolName: true, province: true },
    });

    // Nếu giáo viên đã VERIFIED mà đổi tên trường hoặc tỉnh thành -> chuyển về PENDING để duyệt lại
    const changedInstitution =
      existing &&
      existing.verificationStatus === TeacherVerificationStatus.VERIFIED &&
      (existing.schoolName !== input.schoolName ||
        existing.province !== input.province);

    const nextStatus =
      existing?.verificationStatus === TeacherVerificationStatus.VERIFIED &&
      !changedInstitution
        ? TeacherVerificationStatus.VERIFIED
        : TeacherVerificationStatus.PENDING;

    const saved = await this.prisma.teacherProfile.upsert({
      where: { userId },
      update: {
        schoolName: input.schoolName,
        province: input.province,
        teachingGradeIds: validatedGrades,
        bio: input.bio ?? null,
        verificationStatus: nextStatus,
        ...(changedInstitution ? { verifiedAt: null } : {}),
      },
      create: {
        userId,
        schoolName: input.schoolName,
        province: input.province,
        teachingGradeIds: validatedGrades,
        bio: input.bio ?? null,
        verificationStatus: TeacherVerificationStatus.PENDING,
      },
    });

    const dto = toTeacherProfileDto(saved);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không thể lưu hồ sơ giáo viên.",
      });
    }
    return dto;
  }

  async getVerifiedOverview(userId: string): Promise<TeacherOverviewDto> {
    const profile = await this.prisma.teacherProfile.findUnique({
      where: { userId },
    });
    if (
      !profile ||
      profile.verificationStatus !== TeacherVerificationStatus.VERIFIED
    ) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy hồ sơ giáo viên đã xác minh.",
      });
    }

    const [classCount, activeAssignmentsCount] = await Promise.all([
      this.prisma.studyGroup.count({
        where: { ownerId: userId, status: StudyGroupStatus.ACTIVE },
      }),
      this.prisma.groupAssignment.count({
        where: { teacherId: userId, status: AssignmentStatus.OPEN },
      }),
    ]);

    return {
      teacherUserId: profile.userId,
      schoolName: profile.schoolName,
      province: profile.province,
      verificationStatus: "VERIFIED",
      verifiedAt: profile.verifiedAt ? profile.verifiedAt.toISOString() : null,
      teachingGradeIds: parseTeachingGradeIds(profile.teachingGradeIds),
      classCount,
      activeAssignmentsCount,
    };
  }
}

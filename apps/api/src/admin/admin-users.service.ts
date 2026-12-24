import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdminAdjustXpResultDto,
  AdminUserDetailDto,
  AdminUserListItemDto,
  ApiSuccessResponse,
  RebuildLeaderboardResultDto,
  TeacherProfileDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type AdminAdjustXpRequest,
  type AdminTeacherDecisionRequest,
  type AdminUpdateUserStatusRequest,
  type AdminUsersQuery,
} from "@learnchemix/shared-validation";
import {
  AdminAuditActionCode,
  Prisma,
  RoleCode,
  TeacherVerificationStatus,
  XpSourceType,
} from "@prisma/client";
import { PrismaService } from "../database/database.module";
import { LeaderboardService } from "../leaderboard/leaderboard.service";
import {
  toAdminUserListItemDto,
  toTeacherProfileDto,
} from "../users/users.mapper";
import { FULL_USER_INCLUDE } from "../users/users.service";
import { XpService } from "../xp/xp.service";
import { AuditLogService } from "./audit-log.service";

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly xpService: XpService,
    private readonly leaderboardService: LeaderboardService,
  ) {}

  async listUsers(
    query: AdminUsersQuery,
    includeFullDetails: boolean,
  ): Promise<ApiSuccessResponse<AdminUserListItemDto[]>> {
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.role
        ? {
            userRoles: {
              some: {
                role: { code: query.role },
              },
            },
          }
        : {}),
      ...(query.teacherVerificationStatus
        ? {
            teacherProfile: {
              is: { verificationStatus: query.teacherVerificationStatus },
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { displayName: { contains: query.search, mode: "insensitive" } },
              ...(includeFullDetails
                ? [{ email: { contains: query.search, mode: "insensitive" as const } }]
                : []),
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: FULL_USER_INCLUDE,
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: users.map((user) =>
        toAdminUserListItemDto(user, includeFullDetails),
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getUserDetail(
    userId: string,
    includeFullDetails: boolean,
  ): Promise<AdminUserDetailDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        ...FULL_USER_INCLUDE,
        streak: { select: { totalXp: true, currentStreakDays: true } },
        subscriptions: {
          where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
          include: { plan: { select: { code: true } } },
          orderBy: { expiresAt: "desc" },
          take: 1,
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy người dùng.",
      });
    }

    const [lessonsCompleted, gamesCompleted, quizAttempts, reportsAgainst] =
      await Promise.all([
        this.prisma.userLessonProgress.count({
          where: { userId, status: "COMPLETED" },
        }),
        this.prisma.gameSession.count({
          where: { userId, status: "COMPLETED" },
        }),
        this.prisma.quizAttempt.count({
          where: { userId, status: "SUBMITTED" },
        }),
        this.prisma.contentReport.count({
          where: { targetType: "USER", targetId: userId },
        }),
      ]);

    const summary = toAdminUserListItemDto(user, includeFullDetails);
    const activeSub = user.subscriptions[0];

    return {
      id: summary.id,
      displayName: summary.displayName,
      email: includeFullDetails ? summary.email : null,
      status: summary.status,
      roles: summary.roles,
      gradeName: user.grade?.name ?? null,
      isUnder16: summary.isUnder16,
      parentalConsentStatus: summary.parentalConsentStatus,
      teacherVerificationStatus:
        summary.teacherProfile?.verificationStatus ?? null,
      totalXp: user.streak?.totalXp ?? 0,
      currentStreakDays: user.streak?.currentStreakDays ?? 0,
      lessonsCompletedCount: lessonsCompleted,
      gamesCompletedCount: gamesCompleted,
      quizAttemptsCount: quizAttempts,
      activePlanCode: activeSub?.plan.code ?? "FREE",
      activePlanExpiresAt: activeSub ? activeSub.expiresAt.toISOString() : null,
      reportsAgainstCount: reportsAgainst,
      createdAt: summary.createdAt,
      lastActiveAt: summary.lastActiveAt,
      canManageRolesAndXp: includeFullDetails,
    };
  }

  async updateUserStatus(
    adminUserId: string,
    targetUserId: string,
    input: AdminUpdateUserStatusRequest,
    ipAddress?: string,
  ): Promise<AdminUserListItemDto> {
    if (adminUserId === targetUserId) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Quản trị viên không thể tự khóa tài khoản của chính mình.",
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: targetUserId },
        include: FULL_USER_INCLUDE,
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy người dùng cần cập nhật trạng thái.",
        });
      }

      const nextUser = await tx.user.update({
        where: { id: targetUserId },
        data: { status: input.status },
        include: FULL_USER_INCLUDE,
      });

      await this.auditLogService.record(
        {
          adminUserId,
          actionCode: AdminAuditActionCode.UPDATE_USER_STATUS,
          entityType: "USER",
          entityId: targetUserId,
          beforeSnapshot: { status: existing.status },
          afterSnapshot: { status: nextUser.status, reason: input.reason },
          ipAddress: ipAddress ?? null,
        },
        tx,
      );

      return nextUser;
    });

    // Khi khóa/mở khóa tài khoản -> loại ngay khỏi hoặc đồng bộ lại Bảng xếp hạng Redis
    await this.leaderboardService.syncUserScoresSafe(targetUserId);

    return toAdminUserListItemDto(updated, true);
  }

  async adjustUserXp(
    adminUserId: string,
    targetUserId: string,
    input: AdminAdjustXpRequest,
    ipAddress?: string,
  ): Promise<AdminAdjustXpResultDto> {
    const result = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, status: true },
      });
      if (!target) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy người dùng cần điều chỉnh XP.",
        });
      }

      const sourceId = randomUUID();
      const awarded = await this.xpService.awardXpTx(tx, {
        userId: targetUserId,
        sourceType: XpSourceType.ADMIN_ADJUST,
        sourceId,
        xpDelta: input.xpDelta,
        note: input.reason,
        countsAsStudyActivity: false,
      });

      await this.auditLogService.record(
        {
          adminUserId,
          actionCode: AdminAuditActionCode.ADJUST_XP,
          entityType: "XP_TRANSACTION",
          entityId: awarded.transactionId ?? sourceId,
          beforeSnapshot: {
            userId: targetUserId,
            previousTotalXp: awarded.totalXp - input.xpDelta,
          },
          afterSnapshot: {
            userId: targetUserId,
            xpDelta: input.xpDelta,
            newTotalXp: awarded.totalXp,
            reason: input.reason,
          },
          ipAddress: ipAddress ?? null,
        },
        tx,
      );

      return {
        userId: targetUserId,
        transactionId: awarded.transactionId ?? sourceId,
        xpDelta: input.xpDelta,
        newTotalXp: awarded.totalXp,
        reason: input.reason,
      };
    });

    // Đồng bộ Redis sau khi commit; lỗi Redis không làm hủy giao dịch điều chỉnh XP
    await this.leaderboardService.syncUserScoresSafe(targetUserId);

    return result;
  }

  async rebuildLeaderboard(): Promise<RebuildLeaderboardResultDto> {
    return this.leaderboardService.rebuildAllFromPostgres();
  }

  async verifyTeacher(
    adminUserId: string,
    targetUserId: string,
    input: AdminTeacherDecisionRequest,
    ipAddress?: string,
  ): Promise<TeacherProfileDto> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
        include: {
          userRoles: { include: { role: true } },
          teacherProfile: true,
        },
      });
      if (!target) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy tài khoản giáo viên.",
        });
      }

      const isTeacher = target.userRoles.some(
        (ur) => ur.role.code === RoleCode.TEACHER,
      );
      if (!isTeacher || !target.teacherProfile) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Người dùng này chưa có vai trò hoặc hồ sơ Giáo viên để xét duyệt.",
        });
      }

      const now = new Date();
      const updatedProfile = await tx.teacherProfile.update({
        where: { userId: targetUserId },
        data: {
          verificationStatus: TeacherVerificationStatus.VERIFIED,
          verifiedAt: now,
        },
      });

      await this.auditLogService.record(
        {
          adminUserId,
          actionCode: AdminAuditActionCode.VERIFY_TEACHER,
          entityType: "TEACHER_PROFILE",
          entityId: targetUserId,
          beforeSnapshot: {
            verificationStatus: target.teacherProfile.verificationStatus,
            schoolName: target.teacherProfile.schoolName,
            province: target.teacherProfile.province,
          },
          afterSnapshot: {
            verificationStatus: updatedProfile.verificationStatus,
            verifiedAt: now.toISOString(),
            reason: input.reason,
          },
          ipAddress: ipAddress ?? null,
        },
        tx,
      );

      return updatedProfile;
    });

    const dto = toTeacherProfileDto(saved);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không thể trả về hồ sơ giáo viên sau khi xác minh.",
      });
    }
    return dto;
  }

  async rejectTeacher(
    adminUserId: string,
    targetUserId: string,
    input: AdminTeacherDecisionRequest,
    ipAddress?: string,
  ): Promise<TeacherProfileDto> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
        include: {
          userRoles: { include: { role: true } },
          teacherProfile: true,
        },
      });
      if (!target || !target.teacherProfile) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy hồ sơ giáo viên cần từ chối.",
        });
      }

      const updatedProfile = await tx.teacherProfile.update({
        where: { userId: targetUserId },
        data: {
          verificationStatus: TeacherVerificationStatus.UNVERIFIED,
          verifiedAt: null,
        },
      });

      await this.auditLogService.record(
        {
          adminUserId,
          actionCode: AdminAuditActionCode.REJECT_TEACHER,
          entityType: "TEACHER_PROFILE",
          entityId: targetUserId,
          beforeSnapshot: {
            verificationStatus: target.teacherProfile.verificationStatus,
            schoolName: target.teacherProfile.schoolName,
            province: target.teacherProfile.province,
          },
          afterSnapshot: {
            verificationStatus: updatedProfile.verificationStatus,
            reason: input.reason,
          },
          ipAddress: ipAddress ?? null,
        },
        tx,
      );

      return updatedProfile;
    });

    const dto = toTeacherProfileDto(saved);
    if (!dto) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không thể trả về hồ sơ giáo viên sau khi từ chối.",
      });
    }
    return dto;
  }
}

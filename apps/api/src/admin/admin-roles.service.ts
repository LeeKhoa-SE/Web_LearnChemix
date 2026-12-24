import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdminAuditLogDto,
  AdminUserListItemDto,
  ApiSuccessResponse,
  RoleDefinitionDto,
} from "@learnchemix/api-contracts";
import {
  ADMIN_ROLE_CODES,
  API_ERROR_CODES,
  auditSnapshotJsonSchema,
  type AdminAuditLogsQuery,
  type AdminUpdateUserRolesRequest,
} from "@learnchemix/shared-validation";
import { AdminAuditActionCode, Prisma, RoleCode, UserStatus } from "@prisma/client";
import { PrismaService } from "../database/database.module";
import { toAdminUserListItemDto } from "../users/users.mapper";
import { FULL_USER_INCLUDE } from "../users/users.service";
import { AuditLogService } from "./audit-log.service";

const ADMIN_ROLE_SET = new Set<string>(ADMIN_ROLE_CODES);

function parseSnapshot(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = auditSnapshotJsonSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

@Injectable()
export class AdminRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
  ) {}

  async listRoles(): Promise<RoleDefinitionDto[]> {
    const roles = await this.prisma.role.findMany({
      include: {
        _count: {
          select: { userRoles: true },
        },
      },
      orderBy: { code: "asc" },
    });

    return roles.map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description,
      requiresTwoFactor: ADMIN_ROLE_SET.has(role.code),
      userCount: role._count.userRoles,
    }));
  }

  async updateUserRoles(
    adminUserId: string,
    targetUserId: string,
    input: AdminUpdateUserRolesRequest,
    ipAddress?: string,
  ): Promise<AdminUserListItemDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: targetUserId },
        include: FULL_USER_INCLUDE,
      });
      if (!target) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy người dùng để phân quyền.",
        });
      }

      const beforeRoleCodes = target.userRoles.map((ur) => ur.role.code);
      const isRemovingOwnSuperAdmin =
        adminUserId === targetUserId &&
        beforeRoleCodes.includes(RoleCode.SUPER_ADMIN) &&
        !input.roleCodes.includes("SUPER_ADMIN");

      if (isRemovingOwnSuperAdmin) {
        const activeSuperAdmins = await tx.userRole.count({
          where: {
            role: { code: RoleCode.SUPER_ADMIN },
            user: { status: UserStatus.ACTIVE },
          },
        });
        if (activeSuperAdmins <= 1) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message:
              "Không thể tự gỡ vai trò SUPER_ADMIN duy nhất còn hoạt động trên hệ thống.",
          });
        }
      }

      const targetRoles = await tx.role.findMany({
        where: { code: { in: input.roleCodes as RoleCode[] } },
      });
      if (targetRoles.length !== input.roleCodes.length) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Danh sách vai trò chứa mã không hợp lệ.",
        });
      }

      const desiredRoleIds = new Set(targetRoles.map((r) => r.id));
      const existingRoleIds = new Set(target.userRoles.map((ur) => ur.roleId));

      const roleIdsToRemove = target.userRoles
        .filter((ur) => !desiredRoleIds.has(ur.roleId))
        .map((ur) => ur.roleId);
      const roleIdsToAdd = targetRoles
        .filter((r) => !existingRoleIds.has(r.id))
        .map((r) => r.id);

      if (roleIdsToRemove.length > 0) {
        await tx.userRole.deleteMany({
          where: {
            userId: targetUserId,
            roleId: { in: roleIdsToRemove },
          },
        });
      }

      if (roleIdsToAdd.length > 0) {
        await tx.userRole.createMany({
          data: roleIdsToAdd.map((roleId) => ({
            userId: targetUserId,
            roleId,
            assignedBy: adminUserId,
          })),
          skipDuplicates: true,
        });
      }

      const refreshed = await tx.user.findUniqueOrThrow({
        where: { id: targetUserId },
        include: FULL_USER_INCLUDE,
      });

      const afterRoleCodes = refreshed.userRoles.map((ur) => ur.role.code);

      await this.auditLogService.record(
        {
          adminUserId,
          actionCode: AdminAuditActionCode.UPDATE_ROLE,
          entityType: "USER_ROLE",
          entityId: targetUserId,
          beforeSnapshot: { roles: beforeRoleCodes },
          afterSnapshot: { roles: afterRoleCodes, reason: input.reason },
          ipAddress: ipAddress ?? null,
        },
        tx,
      );

      return refreshed;
    });

    return toAdminUserListItemDto(updated, true);
  }

  async listAuditLogs(
    query: AdminAuditLogsQuery,
  ): Promise<ApiSuccessResponse<AdminAuditLogDto[]>> {
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(query.actionCode ? { actionCode: query.actionCode } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.adminUserId ? { adminUserId: query.adminUserId } : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, logs] = await Promise.all([
      this.prisma.adminAuditLog.count({ where }),
      this.prisma.adminAuditLog.findMany({
        where,
        include: {
          adminUser: {
            select: { displayName: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: logs.map((log) => ({
        id: log.id,
        adminUserId: log.adminUserId,
        adminDisplayName: log.adminUser.displayName,
        actionCode: log.actionCode,
        entityType: log.entityType,
        entityId: log.entityId,
        beforeSnapshot: parseSnapshot(log.beforeSnapshot),
        afterSnapshot: parseSnapshot(log.afterSnapshot),
        ipAddress: log.ipAddress,
        createdAt: log.createdAt.toISOString(),
      })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }
}

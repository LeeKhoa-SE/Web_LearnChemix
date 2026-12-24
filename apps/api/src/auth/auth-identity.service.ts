import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { API_ERROR_CODES, isUnder16 } from "@learnchemix/shared-validation";
import { Prisma, RoleCode, UserStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import type { VerifiedJwtClaims } from "./jwt-verifier.service";

const AUTH_USER_SELECT = {
  id: true,
  authUserId: true,
  email: true,
  displayName: true,
  status: true,
  dateOfBirth: true,
  lastActiveAt: true,
  userRoles: {
    select: {
      role: {
        select: { code: true },
      },
    },
  },
  teacherProfile: {
    select: { verificationStatus: true },
  },
} as const;

const LAST_ACTIVE_THROTTLE_MS = 5 * 60 * 1000;

@Injectable()
export class AuthIdentityService {
  private readonly logger = new Logger(AuthIdentityService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tra cứu người dùng theo auth_user_id; nếu là lần đăng nhập đầu (kể cả OAuth),
   * tạo users + user_roles + user_preferences trong 1 transaction idempotent.
   * Chặn SUSPENDED/DELETED và chặn liên kết OAuth nếu email chưa xác minh.
   */
  async resolveOrProvisionUser(
    claims: VerifiedJwtClaims,
  ): Promise<AuthenticatedUser> {
    let record = await this.prisma.user.findUnique({
      where: { authUserId: claims.authUserId },
      select: AUTH_USER_SELECT,
    });

    if (!record) {
      if (claims.isOAuth && !claims.emailVerified) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message:
            "Chỉ cho phép liên kết tài khoản OAuth khi địa chỉ email đã được xác minh.",
        });
      }

      const existingByEmail = await this.prisma.user.findUnique({
        where: { email: claims.email },
        select: { id: true, authUserId: true },
      });

      if (existingByEmail && existingByEmail.authUserId !== claims.authUserId) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message:
            "Email này đã gắn với một tài khoản định danh khác. Không thể tự động liên kết.",
        });
      }

      try {
        record = await this.prisma.$transaction(async (tx) => {
          const studentRole = await tx.role.findUnique({
            where: { code: RoleCode.STUDENT },
            select: { id: true },
          });
          if (!studentRole) {
            throw new ServiceUnavailableException({
              code: API_ERROR_CODES.INTERNAL_ERROR,
              message: "Danh mục vai trò hệ thống chưa được khởi tạo.",
            });
          }

          const createdUser = await tx.user.create({
            data: {
              authUserId: claims.authUserId,
              email: claims.email,
              displayName: claims.suggestedDisplayName,
              status: UserStatus.ACTIVE,
              lastActiveAt: new Date(),
              userRoles: {
                create: {
                  roleId: studentRole.id,
                  assignedBy: null,
                },
              },
              preferences: {
                create: {},
              },
            },
            select: AUTH_USER_SELECT,
          });

          return createdUser;
        });
      } catch (error) {
        // Race condition khi 2 request song song ở lần đăng nhập đầu → đọc lại bản ghi vừa tạo
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          record = await this.prisma.user.findUnique({
            where: { authUserId: claims.authUserId },
            select: AUTH_USER_SELECT,
          });
        } else {
          throw error;
        }
      }
    }

    if (!record) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Không thể đồng bộ hồ sơ tài khoản người dùng.",
      });
    }

    if (record.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Tài khoản của bạn đang bị tạm khóa. Vui lòng liên hệ hỗ trợ.",
      });
    }

    if (record.status === UserStatus.DELETED) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Tài khoản này không còn hiệu lực trên hệ thống.",
      });
    }

    const now = Date.now();
    if (
      !record.lastActiveAt ||
      now - record.lastActiveAt.getTime() > LAST_ACTIVE_THROTTLE_MS
    ) {
      await this.prisma.user
        .update({
          where: { id: record.id },
          data: { lastActiveAt: new Date(now) },
        })
        .catch((err: unknown) => {
          this.logger.warn(
            `Không thể cập nhật lastActiveAt cho userId=${record.id}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        });
    }

    return {
      userId: record.id,
      authUserId: record.authUserId,
      email: record.email,
      displayName: record.displayName,
      status: record.status,
      roles: record.userRoles.map((item) => item.role.code),
      mfaVerified: claims.aal === "aal2",
      aal: claims.aal,
      dateOfBirth: record.dateOfBirth,
      isUnder16: isUnder16(record.dateOfBirth),
      teacherVerificationStatus:
        record.teacherProfile?.verificationStatus ?? null,
    };
  }
}

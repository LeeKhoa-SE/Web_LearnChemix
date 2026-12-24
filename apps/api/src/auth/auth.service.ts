import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  CurrentUserDto,
  ForgotPasswordResponseDto,
  RegisterResponseDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  CURRENT_TERMS_VERSION,
  teachingGradeIdsJsonSchema,
  type ForgotPasswordRequest,
  type RegisterRequest,
  type SyncProfileRequest,
} from "@learnchemix/shared-validation";
import {
  Prisma,
  RoleCode,
  TeacherVerificationStatus,
  UserStatus,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { EnvService } from "../config/env.module";
import { CurriculumService } from "../curriculum/curriculum.service";
import { PrismaService } from "../database/database.module";
import { UsersService } from "../users/users.service";
import { SupabaseAuthService } from "./supabase-auth.service";

const FORGOT_PASSWORD_NEUTRAL_MESSAGE =
  "Nếu địa chỉ email đã được đăng ký trên LearnChemix, hướng dẫn khôi phục mật khẩu đã được gửi tới hộp thư của bạn.";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
    private readonly curriculumService: CurriculumService,
    private readonly usersService: UsersService,
    private readonly supabaseAuth: SupabaseAuthService,
  ) {}

  async register(input: RegisterRequest): Promise<RegisterResponseDto> {
    const existingEmail = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException({
        code: API_ERROR_CODES.CONFLICT,
        message: "Email này đã được đăng ký tài khoản trên hệ thống.",
      });
    }

    if (input.gradeId) {
      await this.curriculumService.ensureGradeExists(input.gradeId);
    }

    const validatedTeachingGrades =
      input.role === "TEACHER"
        ? teachingGradeIdsJsonSchema.parse(input.teachingGradeIds ?? [])
        : [];

    if (input.role === "TEACHER") {
      await this.curriculumService.ensureGradesExist(validatedTeachingGrades);
    }

    const targetRoleCode =
      input.role === "TEACHER" ? RoleCode.TEACHER : RoleCode.STUDENT;

    const targetRole = await this.prisma.role.findUnique({
      where: { code: targetRoleCode },
      select: { id: true, code: true },
    });
    if (!targetRole) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Danh mục vai trò hệ thống chưa được khởi tạo.",
      });
    }

    // 1. Tạo tài khoản trên Supabase Auth (app tuyệt đối không lưu mật khẩu)
    const authAccount = await this.supabaseAuth.createAuthUser({
      email: input.email,
      password: input.password,
      displayName: input.displayName,
    });

    // 2. Tạo users + user_roles + user_preferences (+ teacher_profiles) trong 1 transaction
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            authUserId: authAccount.authUserId,
            email: input.email,
            displayName: input.displayName,
            dateOfBirth: input.dateOfBirth
              ? new Date(`${input.dateOfBirth}T00:00:00.000Z`)
              : null,
            gradeId: input.gradeId ?? null,
            termsVersion: input.termsVersion || CURRENT_TERMS_VERSION,
            termsAcceptedAt: new Date(),
            status: UserStatus.ACTIVE,
            userRoles: {
              create: {
                roleId: targetRole.id,
                assignedBy: null,
              },
            },
            preferences: {
              create: {},
            },
            ...(input.role === "TEACHER"
              ? {
                  teacherProfile: {
                    create: {
                      schoolName: input.schoolName ?? "",
                      province: input.province ?? "",
                      teachingGradeIds: validatedTeachingGrades,
                      verificationStatus: TeacherVerificationStatus.PENDING,
                      bio: input.bio ?? null,
                    },
                  },
                }
              : {}),
          },
          select: {
            id: true,
            displayName: true,
            teacherProfile: {
              select: { verificationStatus: true },
            },
          },
        });

        return user;
      });

      return {
        userId: created.id,
        displayName: created.displayName,
        roles: [targetRole.code],
        teacherVerificationStatus:
          created.teacherProfile?.verificationStatus ?? null,
        emailVerificationRequired: authAccount.emailVerificationRequired,
        message:
          input.role === "TEACHER"
            ? "Đăng ký tài khoản Giáo viên thành công. Hồ sơ đang ở trạng thái chờ quản trị viên xác minh (PENDING)."
            : "Đăng ký tài khoản Học sinh thành công. Vui lòng kiểm tra email để xác nhận tài khoản.",
      };
    } catch (error) {
      // Hoàn tác tài khoản Supabase Auth nếu transaction DB thất bại
      await this.supabaseAuth.deleteAuthUser(authAccount.authUserId);
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Email này đã được đăng ký tài khoản trên hệ thống.",
        });
      }
      throw error;
    }
  }

  async forgotPassword(
    input: ForgotPasswordRequest,
  ): Promise<ForgotPasswordResponseDto> {
    const redirectTo = `${this.env.appUrl.replace(/\/+$/, "")}/reset-password`;
    await this.supabaseAuth.sendPasswordResetEmail(input.email, redirectTo);
    // Luôn trả cùng 1 thông báo dù email có tồn tại hay không (lc-auth-rbac #6)
    return {
      message: FORGOT_PASSWORD_NEUTRAL_MESSAGE,
    };
  }

  async getMe(user: AuthenticatedUser): Promise<CurrentUserDto> {
    return this.usersService.getCurrentUserProfile(user.userId, user.mfaVerified);
  }

  async syncProfile(
    user: AuthenticatedUser,
    input: SyncProfileRequest,
  ): Promise<CurrentUserDto> {
    return this.usersService.updateMyProfile(user.userId, user.mfaVerified, {
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
      ...(input.gradeId !== undefined ? { gradeId: input.gradeId } : {}),
      ...(input.termsAccepted === true
        ? {
            termsAccepted: true,
            termsVersion: input.termsVersion ?? CURRENT_TERMS_VERSION,
          }
        : {}),
    });
  }
}

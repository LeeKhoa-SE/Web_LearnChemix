import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AdminAdjustXpResultDto,
  AdminUserDetailDto,
  AdminUserListItemDto,
  ApiSuccessResponse,
  RebuildLeaderboardResultDto,
  TeacherProfileDto,
} from "@learnchemix/api-contracts";
import {
  adminAdjustXpSchema,
  adminTeacherDecisionSchema,
  adminUpdateUserStatusSchema,
  adminUsersQuerySchema,
  uuidParamSchema,
  type AdminAdjustXpRequest,
  type AdminTeacherDecisionRequest,
  type AdminUpdateUserStatusRequest,
  type AdminUsersQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdminUsersService } from "./admin-users.service";

@ApiTags("admin-users")
@ApiBearerAuth()
@RequireAdmin2fa()
@Controller("admin")
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get("users")
  @Roles("SUPER_ADMIN", "SUPPORT_AGENT")
  @ApiOperation({
    summary:
      "Danh sách người dùng phân trang (SUPER_ADMIN xem đầy đủ; SUPPORT_AGENT xem hồ sơ tối thiểu — QD-04)",
  })
  async listUsers(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(adminUsersQuerySchema)) query: AdminUsersQuery,
  ): Promise<ApiSuccessResponse<AdminUserListItemDto[]>> {
    const includeFullDetails = user.roles.includes("SUPER_ADMIN");
    return this.adminUsersService.listUsers(query, includeFullDetails);
  }

  @Get("users/:userId")
  @Roles("SUPER_ADMIN", "SUPPORT_AGENT")
  @ApiOperation({
    summary:
      "Hồ sơ người dùng chi tiết cho Admin (W26 — SUPER_ADMIN xem đủ; SUPPORT_AGENT chỉ xem tối thiểu không sửa quyền/XP)",
  })
  async getUserDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("userId", new ZodValidationPipe(uuidParamSchema)) userId: string,
  ): Promise<AdminUserDetailDto> {
    const includeFullDetails = user.roles.includes("SUPER_ADMIN");
    return this.adminUsersService.getUserDetail(userId, includeFullDetails);
  }

  @Patch("users/:userId/status")
  @Roles("SUPER_ADMIN")
  @RateLimit({
    keyPrefix: "admin:user-status",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Khóa hoặc mở khóa tài khoản người dùng (chỉ SUPER_ADMIN + 2FA, ghi audit log)",
  })
  async updateUserStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("userId", new ZodValidationPipe(uuidParamSchema)) userId: string,
    @Body(new ZodValidationPipe(adminUpdateUserStatusSchema))
    body: AdminUpdateUserStatusRequest,
    @Req() request: RequestWithId,
  ): Promise<AdminUserListItemDto> {
    return this.adminUsersService.updateUserStatus(
      admin.userId,
      userId,
      body,
      request.ip,
    );
  }

  @Post("users/:userId/xp-adjust")
  @Roles("SUPER_ADMIN")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "admin:xp-adjust",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Điều chỉnh XP (cộng hoặc thêm dòng âm) cho người dùng — chỉ SUPER_ADMIN + 2FA, bắt buộc lý do & audit log (QD-05)",
  })
  async adjustUserXp(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("userId", new ZodValidationPipe(uuidParamSchema)) userId: string,
    @Body(new ZodValidationPipe(adminAdjustXpSchema))
    body: AdminAdjustXpRequest,
    @Req() request: RequestWithId,
  ): Promise<AdminAdjustXpResultDto> {
    return this.adminUsersService.adjustUserXp(
      admin.userId,
      userId,
      body,
      request.ip,
    );
  }

  @Post("leaderboard/rebuild")
  @Roles("SUPER_ADMIN")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "admin:leaderboard-rebuild",
    limit: 5,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Dựng lại toàn bộ Bảng xếp hạng Redis Sorted Sets từ sổ cái PostgreSQL (chỉ SUPER_ADMIN + 2FA)",
  })
  async rebuildLeaderboard(): Promise<RebuildLeaderboardResultDto> {
    return this.adminUsersService.rebuildLeaderboard();
  }

  @Post("teachers/:userId/verify")
  @Roles("SUPER_ADMIN")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "admin:verify-teacher",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Duyệt xác minh Giáo viên sang VERIFIED (chỉ SUPER_ADMIN + 2FA, ghi audit log — QD-14)",
  })
  async verifyTeacher(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("userId", new ZodValidationPipe(uuidParamSchema)) userId: string,
    @Body(new ZodValidationPipe(adminTeacherDecisionSchema))
    body: AdminTeacherDecisionRequest,
    @Req() request: RequestWithId,
  ): Promise<TeacherProfileDto> {
    return this.adminUsersService.verifyTeacher(
      admin.userId,
      userId,
      body,
      request.ip,
    );
  }

  @Post("teachers/:userId/reject")
  @Roles("SUPER_ADMIN")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "admin:reject-teacher",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Từ chối xác minh Giáo viên (chuyển về UNVERIFIED, ghi audit log — QD-14)",
  })
  async rejectTeacher(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("userId", new ZodValidationPipe(uuidParamSchema)) userId: string,
    @Body(new ZodValidationPipe(adminTeacherDecisionSchema))
    body: AdminTeacherDecisionRequest,
    @Req() request: RequestWithId,
  ): Promise<TeacherProfileDto> {
    return this.adminUsersService.rejectTeacher(
      admin.userId,
      userId,
      body,
      request.ip,
    );
  }
}

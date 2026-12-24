import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  CurrentUserDto,
  DeleteAccountResponseDto,
  OwnedUserProfileDto,
  StudentDashboardDto,
  UserDataExportDto,
  UserPreferencesDto,
} from "@learnchemix/api-contracts";
import {
  deleteAccountRequestSchema,
  updateUserPreferencesSchema,
  updateUserProfileSchema,
  uuidParamSchema,
  type DeleteAccountRequest,
  type UpdateUserPreferencesRequest,
  type UpdateUserProfileRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireOwner } from "../common/decorators/require-owner.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { UsersService } from "./users.service";

@ApiTags("users")
@ApiBearerAuth()
@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get(":id/profile")
  @RequireOwner("id")
  @ApiOperation({
    summary: "Xem hồ sơ theo ID (chỉ chủ sở hữu mới được truy cập — chống IDOR)",
  })
  @ApiOkResponse({ description: "Hồ sơ người dùng thuộc sở hữu của người gọi" })
  async getOwnedProfile(
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<OwnedUserProfileDto> {
    return this.usersService.getOwnedProfile(id);
  }

  @Patch("me")
  @RateLimit({ keyPrefix: "users:update-me", limit: 20, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Cập nhật hồ sơ cá nhân của người dùng hiện tại" })
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateUserProfileSchema))
    body: UpdateUserProfileRequest,
  ): Promise<CurrentUserDto> {
    return this.usersService.updateMyProfile(user.userId, user.mfaVerified, body);
  }

  @Get("me/dashboard")
  @ApiOperation({
    summary:
      "Tổng quan học tập cá nhân W01 (XP, chuỗi ngày học, hạng toàn server, tiến độ bài/thí nghiệm/game, lịch sử XP)",
  })
  async getDashboard(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentDashboardDto> {
    return this.usersService.getMyDashboard(user.userId);
  }

  @Get("me/preferences")
  @ApiOperation({ summary: "Xem cài đặt học tập và quyền riêng tư cá nhân" })
  async getPreferences(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserPreferencesDto> {
    return this.usersService.getMyPreferences(user.userId);
  }

  @Patch("me/preferences")
  @RateLimit({
    keyPrefix: "users:update-preferences",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Cập nhật cài đặt học tập và quyền riêng tư cá nhân" })
  async updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateUserPreferencesSchema))
    body: UpdateUserPreferencesRequest,
  ): Promise<UserPreferencesDto> {
    return this.usersService.updateMyPreferences(user.userId, body);
  }

  @Get("me/export")
  @RateLimit({
    keyPrefix: "users:export",
    limit: 5,
    windowSeconds: 3600,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Xuất bản sao JSON toàn bộ dữ liệu học tập & cá nhân của chính người dùng (W15)",
  })
  async exportMyData(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserDataExportDto> {
    return this.usersService.exportMyData(user.userId);
  }

  @Post("me/delete-request")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "users:delete-request",
    limit: 3,
    windowSeconds: 3600,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Yêu cầu xóa tài khoản & ẩn danh hóa dữ liệu cá nhân (W15 — bắt buộc xác nhận XOA TAI KHOAN)",
  })
  async requestAccountDeletion(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(deleteAccountRequestSchema))
    body: DeleteAccountRequest,
  ): Promise<DeleteAccountResponseDto> {
    return this.usersService.requestAccountDeletion(user.userId, body);
  }
}

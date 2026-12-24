import { Body, Controller, Get, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  TeacherOverviewDto,
  TeacherProfileDto,
} from "@learnchemix/api-contracts";
import {
  upsertTeacherProfileSchema,
  type UpsertTeacherProfileRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireVerifiedTeacher } from "../common/decorators/require-verified-teacher.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { TeachersService } from "./teachers.service";

@ApiTags("teachers")
@ApiBearerAuth()
@Controller("teachers")
export class TeachersController {
  constructor(private readonly teachersService: TeachersService) {}

  @Get("profile")
  @Roles("TEACHER")
  @ApiOperation({
    summary: "Xem hồ sơ giảng dạy và trạng thái xác minh Giáo viên (QD-14)",
  })
  async getMyProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherProfileDto | null> {
    return this.teachersService.getMyProfile(user.userId);
  }

  @Put("profile")
  @Roles("TEACHER")
  @RateLimit({
    keyPrefix: "teachers:upsert-profile",
    limit: 10,
    windowSeconds: 900,
    byUser: true,
  })
  @ApiOperation({
    summary: "Cập nhật hồ sơ trường/tỉnh/khối giảng dạy để gửi duyệt xác minh Giáo viên",
  })
  async upsertMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertTeacherProfileSchema))
    body: UpsertTeacherProfileRequest,
  ): Promise<TeacherProfileDto> {
    return this.teachersService.upsertMyProfile(user.userId, body);
  }

  @Get("overview")
  @Roles("TEACHER")
  @RequireVerifiedTeacher()
  @ApiOperation({
    summary:
      "Tổng quan không gian Giáo viên (chỉ cho phép TEACHER đã được SUPER_ADMIN xác minh VERIFIED — QD-14)",
  })
  async getOverview(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TeacherOverviewDto> {
    return this.teachersService.getVerifiedOverview(user.userId);
  }
}

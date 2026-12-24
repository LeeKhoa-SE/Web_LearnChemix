import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  CurrentUserDto,
  ForgotPasswordResponseDto,
  RegisterResponseDto,
} from "@learnchemix/api-contracts";
import {
  forgotPasswordRequestSchema,
  registerRequestSchema,
  syncProfileRequestSchema,
  type ForgotPasswordRequest,
  type RegisterRequest,
  type SyncProfileRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Public } from "../common/decorators/public.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { AuthService } from "./auth.service";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ keyPrefix: "auth:register", limit: 5, windowSeconds: 900 })
  @ApiOperation({
    summary:
      "Đăng ký tài khoản Học sinh hoặc Giáo viên (chỉ cho phép STUDENT/TEACHER; QD-08 & QD-14)",
  })
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
  ): Promise<RegisterResponseDto> {
    return this.authService.register(body);
  }

  @Public()
  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ keyPrefix: "auth:forgot-password", limit: 5, windowSeconds: 900 })
  @ApiOperation({
    summary:
      "Yêu cầu khôi phục mật khẩu (luôn trả thông báo trung tính tránh lộ email tồn tại)",
  })
  @ApiOkResponse({ description: "Thông báo trung tính về email khôi phục mật khẩu" })
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordRequestSchema))
    body: ForgotPasswordRequest,
  ): Promise<ForgotPasswordResponseDto> {
    return this.authService.forgotPassword(body);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      "Lấy thông tin tài khoản hiện tại kèm vai trò RBAC từ DB, trạng thái 2FA, đồng ý phụ huynh và xác minh GV",
  })
  async getMe(@CurrentUser() user: AuthenticatedUser): Promise<CurrentUserDto> {
    return this.authService.getMe(user);
  }

  @Post("sync-profile")
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "auth:sync-profile",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Hoàn thiện hoặc đồng bộ hồ sơ sau lần đăng nhập đầu / OAuth (ngày sinh, khối lớp, điều khoản)",
  })
  async syncProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(syncProfileRequestSchema))
    body: SyncProfileRequest,
  ): Promise<CurrentUserDto> {
    return this.authService.syncProfile(user, body);
  }
}

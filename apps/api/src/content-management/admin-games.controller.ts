import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AdminGameLevelDetailDto,
  AdminGameLevelListItemDto,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";
import {
  adminCreateGameLevelSchema,
  adminGameLevelsQuerySchema,
  adminReplaceGameStepsSchema,
  adminUpdateGameLevelSchema,
  adminUpdateGameLevelStatusSchema,
  uuidParamSchema,
  type AdminCreateGameLevelRequest,
  type AdminGameLevelsQuery,
  type AdminReplaceGameStepsRequest,
  type AdminUpdateGameLevelRequest,
  type AdminUpdateGameLevelStatusRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdminGamesService } from "./admin-games.service";

@ApiTags("admin-games")
@ApiBearerAuth()
@RequireAdmin2fa()
@Controller("admin/games/levels")
export class AdminGamesController {
  constructor(private readonly service: AdminGamesService) {}

  @Get()
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary:
      "Danh sách màn chơi CMS phân trang (SUPPORT_AGENT chỉ xem; khóa AI luôn bắt buộc — QD-07)",
  })
  async listLevels(
    @Query(new ZodValidationPipe(adminGameLevelsQuerySchema))
    query: AdminGameLevelsQuery,
  ): Promise<ApiSuccessResponse<AdminGameLevelListItemDto[]>> {
    return this.service.listLevels(query);
  }

  @Get(":levelId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary: "Chi tiết đầy đủ kịch bản màn chơi cho quản trị viên (2FA)",
  })
  async getLevelDetail(
    @Param("levelId", new ZodValidationPipe(uuidParamSchema)) levelId: string,
  ): Promise<AdminGameLevelDetailDto> {
    return this.service.getLevelDetail(levelId);
  }

  @Post()
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:games:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Tạo mới màn chơi mô phỏng (mặc định DRAFT)" })
  async createLevel(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminCreateGameLevelSchema))
    body: AdminCreateGameLevelRequest,
  ): Promise<AdminGameLevelDetailDto> {
    return this.service.createLevel(actor, body);
  }

  @Patch(":levelId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:games:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Cập nhật thông tin chung của màn chơi" })
  async updateLevel(
    @Param("levelId", new ZodValidationPipe(uuidParamSchema)) levelId: string,
    @Body(new ZodValidationPipe(adminUpdateGameLevelSchema))
    body: AdminUpdateGameLevelRequest,
  ): Promise<AdminGameLevelDetailDto> {
    return this.service.updateLevel(levelId, body);
  }

  @Put(":levelId/steps")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:games:write",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Cập nhật kịch bản bước, câu hỏi và phương án của màn chơi",
  })
  async replaceSteps(
    @Param("levelId", new ZodValidationPipe(uuidParamSchema)) levelId: string,
    @Body(new ZodValidationPipe(adminReplaceGameStepsSchema))
    body: AdminReplaceGameStepsRequest,
  ): Promise<AdminGameLevelDetailDto> {
    return this.service.replaceSteps(levelId, body);
  }

  @Patch(":levelId/status")
  @HttpCode(HttpStatus.OK)
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({
    keyPrefix: "admin:games:status",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Chuyển trạng thái màn chơi (DRAFT / PUBLISHED / ARCHIVED) kèm Cổng kiểm duyệt và audit log",
  })
  async updateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("levelId", new ZodValidationPipe(uuidParamSchema)) levelId: string,
    @Body(new ZodValidationPipe(adminUpdateGameLevelStatusSchema))
    body: AdminUpdateGameLevelStatusRequest,
    @Req() req: RequestWithId,
  ): Promise<AdminGameLevelDetailDto> {
    return this.service.updateStatus(actor, levelId, body, req.ip);
  }
}

import {
  Body,
  Controller,
  Delete,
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
  AdminExperimentDetailDto,
  AdminExperimentListItemDto,
  AdminExperimentMediaDto,
  ApiSuccessResponse,
} from "@learnchemix/api-contracts";
import {
  adminCreateExperimentMediaSchema,
  adminCreateExperimentSchema,
  adminExperimentsQuerySchema,
  adminReplaceExperimentStepsSchema,
  adminUpdateExperimentSchema,
  adminUpdateExperimentStatusSchema,
  uuidParamSchema,
  type AdminCreateExperimentMediaRequest,
  type AdminCreateExperimentRequest,
  type AdminExperimentsQuery,
  type AdminReplaceExperimentStepsRequest,
  type AdminUpdateExperimentRequest,
  type AdminUpdateExperimentStatusRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdminExperimentsService } from "./admin-experiments.service";

@ApiTags("admin-experiments")
@ApiBearerAuth()
@RequireAdmin2fa()
@Controller("admin/content/experiments")
export class AdminExperimentsController {
  constructor(private readonly service: AdminExperimentsService) {}

  @Get()
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary: "Danh sách thí nghiệm CMS phân trang (SUPPORT_AGENT chỉ xem — QD-04)",
  })
  async listExperiments(
    @Query(new ZodValidationPipe(adminExperimentsQuerySchema))
    query: AdminExperimentsQuery,
  ): Promise<ApiSuccessResponse<AdminExperimentListItemDto[]>> {
    return this.service.listExperiments(query);
  }

  @Get(":experimentId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({ summary: "Chi tiết thí nghiệm CMS gồm tất cả bước & media" })
  async getDetail(
    @Param("experimentId", new ZodValidationPipe(uuidParamSchema))
    experimentId: string,
  ): Promise<AdminExperimentDetailDto> {
    return this.service.getExperimentDetail(experimentId);
  }

  @Post()
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Tạo thí nghiệm mới ở trạng thái DRAFT" })
  async createExperiment(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminCreateExperimentSchema))
    body: AdminCreateExperimentRequest,
  ): Promise<AdminExperimentDetailDto> {
    return this.service.createExperiment(admin.userId, body);
  }

  @Patch(":experimentId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Cập nhật thông tin & cảnh báo an toàn thí nghiệm" })
  async updateExperiment(
    @Param("experimentId", new ZodValidationPipe(uuidParamSchema))
    experimentId: string,
    @Body(new ZodValidationPipe(adminUpdateExperimentSchema))
    body: AdminUpdateExperimentRequest,
  ): Promise<AdminExperimentDetailDto> {
    return this.service.updateExperiment(experimentId, body);
  }

  @Put(":experimentId/steps")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({
    summary: "Cập nhật các bước mô phỏng 2D & mã trạng thái visual_state_key",
  })
  async replaceSteps(
    @Param("experimentId", new ZodValidationPipe(uuidParamSchema))
    experimentId: string,
    @Body(new ZodValidationPipe(adminReplaceExperimentStepsSchema))
    body: AdminReplaceExperimentStepsRequest,
  ): Promise<AdminExperimentDetailDto> {
    return this.service.replaceSteps(experimentId, body);
  }

  @Post(":experimentId/media")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Đính kèm video YouTube hoặc media cho thí nghiệm" })
  async addMedia(
    @Param("experimentId", new ZodValidationPipe(uuidParamSchema))
    experimentId: string,
    @Body(new ZodValidationPipe(adminCreateExperimentMediaSchema))
    body: AdminCreateExperimentMediaRequest,
  ): Promise<AdminExperimentMediaDto> {
    return this.service.addMedia(experimentId, body);
  }

  @Delete(":experimentId/media/:mediaId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Gỡ media khỏi thí nghiệm" })
  async deleteMedia(
    @Param("experimentId", new ZodValidationPipe(uuidParamSchema))
    experimentId: string,
    @Param("mediaId", new ZodValidationPipe(uuidParamSchema)) mediaId: string,
  ): Promise<{ deleted: true; mediaId: string }> {
    return this.service.deleteMedia(experimentId, mediaId);
  }

  @Patch(":experimentId/status")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:status", limit: 20, windowSeconds: 60, byUser: true })
  @ApiOperation({
    summary:
      "Chuyển trạng thái thí nghiệm (chặn Publish nếu thiếu safety_warning / lệch phương trình / thiếu bước 2D hoặc YouTube; ghi audit & sync knowledge_chunks)",
  })
  async updateStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("experimentId", new ZodValidationPipe(uuidParamSchema))
    experimentId: string,
    @Body(new ZodValidationPipe(adminUpdateExperimentStatusSchema))
    body: AdminUpdateExperimentStatusRequest,
    @Req() request: RequestWithId,
  ): Promise<AdminExperimentDetailDto> {
    return this.service.updateStatus(
      admin.userId,
      experimentId,
      body,
      request.ip,
    );
  }
}

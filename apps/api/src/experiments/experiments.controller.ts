import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  ExperimentDetailDto,
  ExperimentListItemDto,
  ExperimentStepQuickCheckResultDto,
  ExperimentViewSummaryDto,
} from "@learnchemix/api-contracts";
import {
  experimentsListQuerySchema,
  recordExperimentViewSchema,
  slugSchema,
  submitQuickCheckSchema,
  uuidParamSchema,
  type ExperimentsListQuery,
  type RecordExperimentViewRequest,
  type SubmitQuickCheckRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { ExperimentsService } from "./experiments.service";

@ApiTags("experiments")
@ApiBearerAuth()
@Controller("experiments")
export class ExperimentsController {
  constructor(private readonly experimentsService: ExperimentsService) {}

  @Get()
  @ApiOperation({
    summary:
      "Thư viện thí nghiệm 2D & YouTube đã xuất bản (phân trang, lọc khối lớp/chuyên đề/chế độ)",
  })
  async listExperiments(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(experimentsListQuerySchema))
    query: ExperimentsListQuery,
  ): Promise<ApiSuccessResponse<ExperimentListItemDto[]>> {
    return this.experimentsService.listPublishedExperiments(user, query);
  }

  @Get(":slug")
  @ApiOperation({
    summary:
      "Chi tiết thí nghiệm 2D + Video thực tế đã xuất bản (tách đáp án câu quan sát nhanh — Bất biến 1)",
  })
  async getExperimentDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
  ): Promise<ExperimentDetailDto> {
    return this.experimentsService.getPublishedExperimentDetail(user, slug);
  }

  @Post(":slug/steps/:stepId/quick-check")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "experiments:quick-check",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Chấm câu hỏi quan sát nhanh của một bước thí nghiệm ở server",
  })
  async submitStepQuickCheck(
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
    @Param("stepId", new ZodValidationPipe(uuidParamSchema)) stepId: string,
    @Body(new ZodValidationPipe(submitQuickCheckSchema))
    body: SubmitQuickCheckRequest,
  ): Promise<ExperimentStepQuickCheckResultDto> {
    return this.experimentsService.submitStepQuickCheck(slug, stepId, body);
  }

  @Post(":slug/view")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "experiments:view",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Ghi nhận bước quan sát và thời gian xem thí nghiệm",
  })
  async recordView(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
    @Body(new ZodValidationPipe(recordExperimentViewSchema))
    body: RecordExperimentViewRequest,
  ): Promise<ExperimentViewSummaryDto> {
    return this.experimentsService.recordView(user, slug, body);
  }
}

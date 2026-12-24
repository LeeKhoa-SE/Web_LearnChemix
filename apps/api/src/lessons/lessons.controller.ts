import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  LessonDetailDto,
  LessonListItemDto,
  LessonProgressSummaryDto,
  LessonReaderDto,
  LessonResourceCatalogItemDto,
  QuickCheckSubmitResultDto,
  SignedDownloadUrlDto,
} from "@learnchemix/api-contracts";
import {
  lessonResourcesCatalogQuerySchema,
  lessonsListQuerySchema,
  slugSchema,
  submitQuickCheckSchema,
  updateLessonProgressSchema,
  uuidParamSchema,
  type LessonResourcesCatalogQuery,
  type LessonsListQuery,
  type SubmitQuickCheckRequest,
  type UpdateLessonProgressRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { LessonsService } from "./lessons.service";

@ApiTags("lessons")
@ApiBearerAuth()
@Controller("lessons")
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get()
  @ApiOperation({
    summary:
      "Thư viện bài học đã xuất bản (phân trang, lọc khối lớp/chuyên đề/từ khóa tiếng Việt không dấu)",
  })
  async listLessons(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(lessonsListQuerySchema)) query: LessonsListQuery,
  ): Promise<ApiSuccessResponse<LessonListItemDto[]>> {
    return this.lessonsService.listPublishedLessons(user, query);
  }

  @Get("resources")
  @ApiOperation({
    summary:
      "Kho tài liệu tổng hợp (W36 /lessons/resources & W39 tài nguyên Giáo viên — lọc theo khối lớp, FREE/PREMIUM, ALL/TEACHER_ONLY)",
  })
  async listResourcesCatalog(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(lessonResourcesCatalogQuerySchema))
    query: LessonResourcesCatalogQuery,
  ): Promise<ApiSuccessResponse<LessonResourceCatalogItemDto[]>> {
    return this.lessonsService.listLessonResourcesCatalog(user, query);
  }

  @Post("resources/:resourceId/signed-url")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "lessons:signed-url",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Cấp Signed URL ngắn hạn (<= 5 phút) tải tài liệu từ bucket riêng tư (kiểm tra FREE/PREMIUM & TEACHER_ONLY, ghi resource_download_logs)",
  })
  async issueResourceSignedUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param("resourceId", new ZodValidationPipe(uuidParamSchema))
    resourceId: string,
    @Req() req: RequestWithId,
  ): Promise<SignedDownloadUrlDto> {
    return this.lessonsService.issueResourceSignedUrl(user, resourceId, req.ip);
  }

  @Get(":slug")
  @ApiOperation({
    summary: "Chi tiết bài học đã xuất bản (chặn xem bài nháp kể cả đoán slug)",
  })
  async getLessonDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
  ): Promise<LessonDetailDto> {
    return this.lessonsService.getPublishedLessonDetail(user, slug);
  }

  @Get(":slug/sections")
  @ApiOperation({
    summary:
      "Nội dung đọc bài 3 cột (đã tách hoàn toàn đáp án đúng & lời giải câu Thử nhớ nhanh — Bất biến 1)",
  })
  async getLessonReader(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
  ): Promise<LessonReaderDto> {
    return this.lessonsService.getPublishedLessonReader(user, slug);
  }

  @Post(":slug/sections/:sectionId/quick-check")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "lessons:quick-check",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Nộp đáp án câu Thử nhớ nhanh trong bài học (server chấm & trả giải thích; không cộng XP riêng — QD-19)",
  })
  async submitQuickCheck(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
    @Param("sectionId", new ZodValidationPipe(uuidParamSchema))
    sectionId: string,
    @Body(new ZodValidationPipe(submitQuickCheckSchema))
    body: SubmitQuickCheckRequest,
  ): Promise<QuickCheckSubmitResultDto> {
    return this.lessonsService.submitQuickCheck(user, slug, sectionId, body);
  }

  @Post(":slug/progress")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "lessons:progress",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Cập nhật tiến độ đọc bài (server tự tính % từ danh sách section thật)",
  })
  async updateProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slug", new ZodValidationPipe(slugSchema)) slug: string,
    @Body(new ZodValidationPipe(updateLessonProgressSchema))
    body: UpdateLessonProgressRequest,
  ): Promise<LessonProgressSummaryDto> {
    return this.lessonsService.updateProgress(user, slug, body);
  }
}

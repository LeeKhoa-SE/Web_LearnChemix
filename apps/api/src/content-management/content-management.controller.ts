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
  AdminLessonDetailDto,
  AdminLessonListItemDto,
  AdminLessonResourceDto,
  ApiSuccessResponse,
  TopicDto,
} from "@learnchemix/api-contracts";
import {
  adminCreateLessonResourceSchema,
  adminCreateLessonSchema,
  adminCreateTopicSchema,
  adminLessonsQuerySchema,
  adminReplaceLessonSectionsSchema,
  adminUpdateLessonSchema,
  adminUpdateLessonStatusSchema,
  adminUpdateTopicSchema,
  uuidParamSchema,
  type AdminCreateLessonRequest,
  type AdminCreateLessonResourceRequest,
  type AdminCreateTopicRequest,
  type AdminLessonsQuery,
  type AdminReplaceLessonSectionsRequest,
  type AdminUpdateLessonRequest,
  type AdminUpdateLessonStatusRequest,
  type AdminUpdateTopicRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { ContentManagementService } from "./content-management.service";

@ApiTags("admin-content")
@ApiBearerAuth()
@RequireAdmin2fa()
@Controller("admin/content")
export class ContentManagementController {
  constructor(private readonly cmsService: ContentManagementService) {}

  @Get("topics")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary: "Danh sách chuyên đề Hóa học (SUPPORT_AGENT chỉ xem — QD-04)",
  })
  async listTopics(): Promise<TopicDto[]> {
    return this.cmsService.listTopics();
  }

  @Post("topics")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Tạo chuyên đề mới theo khối lớp" })
  async createTopic(
    @Body(new ZodValidationPipe(adminCreateTopicSchema))
    body: AdminCreateTopicRequest,
  ): Promise<TopicDto> {
    return this.cmsService.createTopic(body);
  }

  @Patch("topics/:topicId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Cập nhật thông tin chuyên đề" })
  async updateTopic(
    @Param("topicId", new ZodValidationPipe(uuidParamSchema)) topicId: string,
    @Body(new ZodValidationPipe(adminUpdateTopicSchema))
    body: AdminUpdateTopicRequest,
  ): Promise<TopicDto> {
    return this.cmsService.updateTopic(topicId, body);
  }

  @Get("lessons")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary:
      "Danh sách bài học CMS phân trang mọi trạng thái (SUPPORT_AGENT chỉ xem — QD-04)",
  })
  async listLessons(
    @Query(new ZodValidationPipe(adminLessonsQuerySchema))
    query: AdminLessonsQuery,
  ): Promise<ApiSuccessResponse<AdminLessonListItemDto[]>> {
    return this.cmsService.listLessons(query);
  }

  @Get("lessons/:lessonId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT")
  @ApiOperation({
    summary: "Chi tiết bài học CMS gồm tất cả mục nội dung và tài liệu",
  })
  async getLessonDetail(
    @Param("lessonId", new ZodValidationPipe(uuidParamSchema)) lessonId: string,
  ): Promise<AdminLessonDetailDto> {
    return this.cmsService.getLessonDetail(lessonId);
  }

  @Post("lessons")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Tạo bài học mới ở trạng thái DRAFT" })
  async createLesson(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminCreateLessonSchema))
    body: AdminCreateLessonRequest,
  ): Promise<AdminLessonDetailDto> {
    return this.cmsService.createLesson(admin.userId, body);
  }

  @Patch("lessons/:lessonId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Chỉnh sửa metadata và mục tiêu bài học" })
  async updateLesson(
    @Param("lessonId", new ZodValidationPipe(uuidParamSchema)) lessonId: string,
    @Body(new ZodValidationPipe(adminUpdateLessonSchema))
    body: AdminUpdateLessonRequest,
  ): Promise<AdminLessonDetailDto> {
    return this.cmsService.updateLesson(lessonId, body);
  }

  @Put("lessons/:lessonId/sections")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({
    summary: "Cập nhật danh sách mục nội dung, phương trình và câu Thử nhớ nhanh của bài học",
  })
  async replaceSections(
    @Param("lessonId", new ZodValidationPipe(uuidParamSchema)) lessonId: string,
    @Body(new ZodValidationPipe(adminReplaceLessonSectionsSchema))
    body: AdminReplaceLessonSectionsRequest,
  ): Promise<AdminLessonDetailDto> {
    return this.cmsService.replaceLessonSections(lessonId, body);
  }

  @Post("lessons/:lessonId/resources")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({
    summary: "Đính kèm tài liệu R2/MinIO hoặc video YouTube (đã kiểm video ID) cho bài học",
  })
  async addResource(
    @Param("lessonId", new ZodValidationPipe(uuidParamSchema)) lessonId: string,
    @Body(new ZodValidationPipe(adminCreateLessonResourceSchema))
    body: AdminCreateLessonResourceRequest,
  ): Promise<AdminLessonResourceDto> {
    return this.cmsService.addLessonResource(lessonId, body);
  }

  @Delete("lessons/:lessonId/resources/:resourceId")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:write", limit: 30, windowSeconds: 60, byUser: true })
  @ApiOperation({ summary: "Gỡ tài liệu đính kèm khỏi bài học" })
  async deleteResource(
    @Param("lessonId", new ZodValidationPipe(uuidParamSchema)) lessonId: string,
    @Param("resourceId", new ZodValidationPipe(uuidParamSchema))
    resourceId: string,
  ): Promise<{ deleted: true; resourceId: string }> {
    return this.cmsService.deleteLessonResource(lessonId, resourceId);
  }

  @Patch("lessons/:lessonId/status")
  @Roles("SUPER_ADMIN", "CONTENT_EDITOR")
  @RateLimit({ keyPrefix: "cms:status", limit: 20, windowSeconds: 60, byUser: true })
  @ApiOperation({
    summary:
      "Chuyển trạng thái bài học (DRAFT/IN_REVIEW/PUBLISHED/ARCHIVED; kiểm cân bằng phương trình, ghi audit log & đồng bộ knowledge_chunks)",
  })
  async updateLessonStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("lessonId", new ZodValidationPipe(uuidParamSchema)) lessonId: string,
    @Body(new ZodValidationPipe(adminUpdateLessonStatusSchema))
    body: AdminUpdateLessonStatusRequest,
    @Req() request: RequestWithId,
  ): Promise<AdminLessonDetailDto> {
    return this.cmsService.updateLessonStatus(
      admin.userId,
      lessonId,
      body,
      request.ip,
    );
  }
}

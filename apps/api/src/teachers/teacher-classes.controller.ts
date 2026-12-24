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
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  AssignmentStatus,
  GradebookExportJobDto,
  GroupAssignmentItemDto,
  StudyGroupSummaryDto,
  TeacherAssignableTargetsDto,
  TeacherClassGradebookDto,
} from "@learnchemix/api-contracts";
import {
  createStudyGroupSchema,
  createTeacherAssignmentSchema,
  groupsListQuerySchema,
  updateAssignmentStatusSchema,
  updateSubmissionFeedbackSchema,
  uuidParamSchema,
  type CreateStudyGroupRequest,
  type CreateTeacherAssignmentRequest,
  type GroupsListQuery,
  type UpdateAssignmentStatusRequest,
  type UpdateSubmissionFeedbackRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireVerifiedTeacher } from "../common/decorators/require-verified-teacher.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { GradebookExportService } from "./gradebook-export.service";
import { TeacherAssignmentsService } from "./teacher-assignments.service";

@ApiTags("teachers")
@ApiBearerAuth()
@Roles("TEACHER")
@RequireVerifiedTeacher()
@Controller("teachers")
export class TeacherClassesController {
  constructor(
    private readonly teacherAssignmentsService: TeacherAssignmentsService,
    private readonly gradebookExportService: GradebookExportService,
  ) {}

  @Get("classes")
  @ApiOperation({
    summary: "Danh sách lớp học của Giáo viên đã VERIFIED (QD-14)",
  })
  async listClasses(
    @CurrentUser() teacher: AuthenticatedUser,
    @Query(new ZodValidationPipe(groupsListQuerySchema)) query: GroupsListQuery,
  ): Promise<ApiSuccessResponse<StudyGroupSummaryDto[]>> {
    return this.teacherAssignmentsService.listMyClasses(teacher, query);
  }

  @Post("classes")
  @RateLimit({
    keyPrefix: "teachers:create-class",
    limit: 10,
    windowSeconds: 3600,
    byUser: true,
  })
  @ApiOperation({
    summary: "Tạo lớp học mới cho Giáo viên VERIFIED (kiểm hạn mức lớp nguyên tử)",
  })
  async createClass(
    @CurrentUser() teacher: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStudyGroupSchema))
    body: CreateStudyGroupRequest,
  ): Promise<StudyGroupSummaryDto> {
    return this.teacherAssignmentsService.createTeacherClass(teacher, body);
  }

  @Get("assignable-targets")
  @ApiOperation({
    summary:
      "Danh mục học liệu đã xuất bản có thể giao bài (QUIZ, LESSON, GAME_LEVEL, EXPERIMENT — QD-22)",
  })
  async getAssignableTargets(
    @CurrentUser() teacher: AuthenticatedUser,
  ): Promise<TeacherAssignableTargetsDto> {
    return this.teacherAssignmentsService.getAssignableTargets(teacher);
  }

  @Get("classes/:id/gradebook")
  @ApiOperation({
    summary:
      "Bảng điểm lớp học (chỉ chủ lớp VERIFIED; không trả email học sinh)",
  })
  async getClassGradebook(
    @CurrentUser() teacher: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<TeacherClassGradebookDto> {
    return this.teacherAssignmentsService.getClassGradebook(teacher, id);
  }

  @Post("classes/:id/export")
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({
    keyPrefix: "teachers:export-excel",
    limit: 5,
    windowSeconds: 900,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Đẩy tác vụ xuất Excel bảng điểm sang Worker (thoát formula injection, lưu bucket riêng tư & tự xóa sau 15 phút)",
  })
  async requestGradebookExport(
    @CurrentUser() teacher: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<GradebookExportJobDto> {
    return this.gradebookExportService.requestExport(teacher, id);
  }

  @Get("exports/:jobId")
  @ApiOperation({
    summary: "Tra cứu trạng thái & nhận Signed URL ngắn hạn tải bảng điểm Excel",
  })
  async getExportStatus(
    @CurrentUser() teacher: AuthenticatedUser,
    @Param("jobId", new ZodValidationPipe(uuidParamSchema)) jobId: string,
  ): Promise<GradebookExportJobDto> {
    return this.gradebookExportService.getExportStatus(teacher, jobId);
  }

  @Post("assignments")
  @RateLimit({
    keyPrefix: "teachers:assignments",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Giao bài (QUIZ / LESSON / GAME_LEVEL / EXPERIMENT) kèm xáo trộn câu/đáp án và show_answers_after_due (QD-22)",
  })
  async createAssignment(
    @CurrentUser() teacher: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTeacherAssignmentSchema))
    body: CreateTeacherAssignmentRequest,
  ): Promise<GroupAssignmentItemDto> {
    return this.teacherAssignmentsService.createAssignment(teacher, body);
  }

  @Patch("assignments/:id/status")
  @RateLimit({
    keyPrefix: "teachers:assignments",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Đóng/mở bài giao của lớp" })
  async updateAssignmentStatus(
    @CurrentUser() teacher: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(updateAssignmentStatusSchema))
    body: UpdateAssignmentStatusRequest,
  ): Promise<{ assignmentId: string; status: AssignmentStatus }> {
    return this.teacherAssignmentsService.updateAssignmentStatus(
      teacher,
      id,
      body,
    );
  }

  @Patch("submissions/:id/feedback")
  @RateLimit({
    keyPrefix: "teachers:assignments",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Ghi nhận xét của giáo viên cho bài nộp học sinh" })
  async updateSubmissionFeedback(
    @CurrentUser() teacher: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(updateSubmissionFeedbackSchema))
    body: UpdateSubmissionFeedbackRequest,
  ): Promise<{ submissionId: string; teacherFeedback: string | null }> {
    return this.teacherAssignmentsService.updateSubmissionFeedback(
      teacher,
      id,
      body,
    );
  }
}

import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  AssignmentSubmissionStatus,
  StudentAssignmentItemDto,
} from "@learnchemix/api-contracts";
import {
  studentAssignmentsQuerySchema,
  uuidParamSchema,
  type StudentAssignmentsQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { TeacherAssignmentsService } from "./teacher-assignments.service";

@ApiTags("assignments")
@ApiBearerAuth()
@Controller("assignments")
export class StudentAssignmentsController {
  constructor(
    private readonly teacherAssignmentsService: TeacherAssignmentsService,
  ) {}

  @Get("me")
  @ApiOperation({
    summary:
      "Danh sách bài tập được Giáo viên giao cho chính học sinh (hiển thị trên Dashboard & Nhóm học — QD-11)",
  })
  async listMyAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(studentAssignmentsQuerySchema))
    query: StudentAssignmentsQuery,
  ): Promise<ApiSuccessResponse<StudentAssignmentItemDto[]>> {
    return this.teacherAssignmentsService.listStudentAssignments(
      user.userId,
      query,
    );
  }

  @Post(":id/sync-submission")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "assignments:sync",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Đồng bộ tiến độ bài giao (LESSON, GAME_LEVEL, EXPERIMENT) vào bảng điểm lớp (tự đánh dấu LATE nếu quá hạn)",
  })
  async syncSubmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<{
    assignmentId: string;
    status: AssignmentSubmissionStatus;
    score10: number | null;
  }> {
    return this.teacherAssignmentsService.syncStudentSubmission(user, id);
  }
}

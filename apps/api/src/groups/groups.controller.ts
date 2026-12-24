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
  GroupMembershipStatus,
  StudyGroupDetailDto,
  StudyGroupSummaryDto,
} from "@learnchemix/api-contracts";
import {
  createStudyGroupSchema,
  decideGroupMemberSchema,
  groupsListQuerySchema,
  joinGroupByCodeSchema,
  updateGroupSettingsSchema,
  uuidParamSchema,
  type CreateStudyGroupRequest,
  type DecideGroupMemberRequest,
  type GroupsListQuery,
  type JoinGroupByCodeRequest,
  type UpdateGroupSettingsRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { GroupsService } from "./groups.service";

@ApiTags("groups")
@ApiBearerAuth()
@Controller("groups")
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Get()
  @ApiOperation({
    summary: "Danh sách nhóm học / lớp học mà người dùng đang tham gia hoặc chờ duyệt",
  })
  async listMyGroups(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(groupsListQuerySchema)) query: GroupsListQuery,
  ): Promise<ApiSuccessResponse<StudyGroupSummaryDto[]>> {
    return this.groupsService.listMyGroups(user, query);
  }

  @Post()
  @RateLimit({
    keyPrefix: "groups:create",
    limit: 10,
    windowSeconds: 3600,
    byUser: true,
  })
  @ApiOperation({
    summary: "Tạo nhóm học mới (mặc định riêng tư, sinh mã mời ngẫu nhiên)",
  })
  async createGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStudyGroupSchema))
    body: CreateStudyGroupRequest,
  ): Promise<StudyGroupSummaryDto> {
    return this.groupsService.createGroup(user, body);
  }

  @Post("join")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "groups:join",
    limit: 10,
    windowSeconds: 900,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Tham gia nhóm/lớp học bằng mã mời (kiểm sĩ số tối đa & chế độ chờ duyệt PENDING)",
  })
  async joinByCode(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(joinGroupByCodeSchema))
    body: JoinGroupByCodeRequest,
  ): Promise<{
    group: StudyGroupSummaryDto;
    membershipStatus: GroupMembershipStatus;
  }> {
    return this.groupsService.joinByInviteCode(user, body);
  }

  @Get(":id")
  @ApiOperation({
    summary:
      "Chi tiết nhóm/lớp học (chỉ thành viên ACTIVE; chỉ trả displayName & avatar, không email)",
  })
  async getGroupDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<StudyGroupDetailDto> {
    return this.groupsService.getGroupDetail(user, id);
  }

  @Patch(":id/settings")
  @RateLimit({
    keyPrefix: "groups:manage",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Cập nhật cài đặt nhóm/lớp (khóa chat, duyệt thành viên, nhắc hạn — chỉ chủ nhóm)",
  })
  async updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(updateGroupSettingsSchema))
    body: UpdateGroupSettingsRequest,
  ): Promise<StudyGroupSummaryDto> {
    return this.groupsService.updateGroupSettings(user, id, body);
  }

  @Post(":id/invite-code/rotate")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "groups:manage",
    limit: 20,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({ summary: "Thu hồi mã mời cũ và sinh mã mời mới (chỉ chủ nhóm)" })
  async rotateInviteCode(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<{ groupId: string; inviteCode: string }> {
    return this.groupsService.rotateInviteCode(user, id);
  }

  @Patch(":id/members/:memberId")
  @RateLimit({
    keyPrefix: "groups:manage",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Duyệt (APPROVE), từ chối (REJECT) hoặc mời rời (REMOVE) thành viên (chỉ chủ nhóm)",
  })
  async decideMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Param("memberId", new ZodValidationPipe(uuidParamSchema)) memberId: string,
    @Body(new ZodValidationPipe(decideGroupMemberSchema))
    body: DecideGroupMemberRequest,
  ): Promise<{ memberId: string; membershipStatus: GroupMembershipStatus }> {
    return this.groupsService.decideMember(user, id, memberId, body);
  }

  @Post(":id/leave")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Thành viên rời khỏi nhóm/lớp học" })
  async leaveGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
  ): Promise<{ left: true; groupId: string }> {
    return this.groupsService.leaveGroup(user, id);
  }
}

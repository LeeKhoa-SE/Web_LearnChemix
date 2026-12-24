import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  GlobalLeaderboardResponseDto,
  GroupLeaderboardResponseDto,
  LeaderboardSnapshotItemDto,
} from "@learnchemix/api-contracts";
import {
  globalLeaderboardQuerySchema,
  leaderboardSnapshotsQuerySchema,
  uuidParamSchema,
  type GlobalLeaderboardQuery,
  type LeaderboardSnapshotsQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { LeaderboardService } from "./leaderboard.service";

@ApiTags("leaderboard")
@ApiBearerAuth()
@Controller("leaderboard")
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get("global")
  @ApiOperation({
    summary:
      "Bảng xếp hạng toàn server (Redis Sorted Sets: tuần / toàn thời gian, lọc khối lớp, chỉ trả displayName/avatar/khối/chuỗi/XP)",
  })
  async getGlobalLeaderboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(globalLeaderboardQuerySchema))
    query: GlobalLeaderboardQuery,
  ): Promise<ApiSuccessResponse<GlobalLeaderboardResponseDto>> {
    return this.leaderboardService.getGlobalLeaderboard(user.userId, query);
  }

  @Get("groups/:groupId")
  @ApiOperation({
    summary:
      "Bảng xếp hạng nội bộ theo nhóm học (Redis Sorted Set lb:group:{groupId} — chỉ thành viên ACTIVE)",
  })
  async getGroupLeaderboard(
    @CurrentUser() user: AuthenticatedUser,
    @Param("groupId", new ZodValidationPipe(uuidParamSchema)) groupId: string,
  ): Promise<GroupLeaderboardResponseDto> {
    return this.leaderboardService.getGroupLeaderboard(user.userId, groupId);
  }

  @Get("snapshots")
  @ApiOperation({
    summary:
      "Lịch sử vinh danh bảng xếp hạng định kỳ theo tuần / tháng từ leaderboard_snapshots",
  })
  async listSnapshots(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(leaderboardSnapshotsQuerySchema))
    query: LeaderboardSnapshotsQuery,
  ): Promise<LeaderboardSnapshotItemDto[]> {
    return this.leaderboardService.listSnapshots(user.userId, query);
  }
}

import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  ApiSuccessResponse,
  UserStreakDto,
  XpTransactionDto,
} from "@learnchemix/api-contracts";
import {
  xpTransactionsQuerySchema,
  type XpTransactionsQuery,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { XpService } from "./xp.service";

@ApiTags("xp-streaks")
@ApiBearerAuth()
@Controller()
export class XpController {
  constructor(private readonly xpService: XpService) {}

  @Get("streaks/me")
  @ApiOperation({
    summary:
      "Thông tin tổng XP và chuỗi ngày học liên tiếp (Asia/Ho_Chi_Minh) của chính người dùng",
  })
  async getMyStreak(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserStreakDto> {
    return this.xpService.getMyStreak(user.userId);
  }

  @Get("xp/me/transactions")
  @ApiOperation({
    summary: "Lịch sử sổ cái xp_transactions phân trang của chính người dùng",
  })
  async listMyTransactions(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(xpTransactionsQuerySchema))
    query: XpTransactionsQuery,
  ): Promise<ApiSuccessResponse<XpTransactionDto[]>> {
    return this.xpService.listMyTransactions(user.userId, query);
  }
}

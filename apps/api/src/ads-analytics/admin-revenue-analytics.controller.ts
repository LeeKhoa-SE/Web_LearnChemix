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
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AdCampaignDto,
  AdPlacementDto,
  AdminAnalyticsSummaryDto,
  AdminRevenueSummaryDto,
  AnalyticsDailyPointDto,
} from "@learnchemix/api-contracts";
import {
  adminCreateAdCampaignSchema,
  adminDaysWindowQuerySchema,
  adminUpdateAdCampaignSchema,
  adminUpdateAdPlacementSchema,
  uuidParamSchema,
  type AdminCreateAdCampaignRequest,
  type AdminDaysWindowQuery,
  type AdminUpdateAdCampaignRequest,
  type AdminUpdateAdPlacementRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdsAnalyticsService } from "./ads-analytics.service";

@ApiTags("admin-revenue-analytics")
@ApiBearerAuth()
@RequireAdmin2fa()
@Controller("admin")
export class AdminRevenueAnalyticsController {
  constructor(private readonly service: AdsAnalyticsService) {}

  @Get("revenue/summary")
  @Roles("SUPER_ADMIN", "ANALYST")
  @ApiOperation({
    summary:
      "Tổng hợp Doanh thu tách bạch (thực thu gói vs ước tính quảng cáo) & đủ 3 slot quảng cáo (W17 — QD-23)",
  })
  async getRevenueSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(adminDaysWindowQuerySchema))
    query: AdminDaysWindowQuery,
  ): Promise<AdminRevenueSummaryDto> {
    return this.service.getAdminRevenueSummary(
      query.days,
      user.roles.includes("SUPER_ADMIN"),
    );
  }

  @Patch("ad-placements/:id")
  @Roles("SUPER_ADMIN")
  @ApiOperation({
    summary:
      "Bật/tắt 1 trong 3 vị trí quảng cáo (chỉ SUPER_ADMIN 2FA, luôn giữ blocked_in_active_study = true, ghi audit log)",
  })
  async updatePlacement(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminUpdateAdPlacementSchema))
    body: AdminUpdateAdPlacementRequest,
    @Req() req: RequestWithId,
  ): Promise<AdPlacementDto> {
    return this.service.updateAdPlacement(admin, id, body, req.ip);
  }

  @Post("ad-campaigns")
  @Roles("SUPER_ADMIN")
  @ApiOperation({
    summary:
      "Tạo chiến dịch tài trợ giáo dục an toàn (chỉ SUPER_ADMIN 2FA, link https://, ghi audit log)",
  })
  async createCampaign(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminCreateAdCampaignSchema))
    body: AdminCreateAdCampaignRequest,
    @Req() req: RequestWithId,
  ): Promise<AdCampaignDto> {
    return this.service.createAdCampaign(admin, body, req.ip);
  }

  @Patch("ad-campaigns/:id")
  @Roles("SUPER_ADMIN")
  @ApiOperation({
    summary: "Cập nhật trạng thái / CPM chiến dịch tài trợ (chỉ SUPER_ADMIN 2FA)",
  })
  async updateCampaign(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("id", new ZodValidationPipe(uuidParamSchema)) id: string,
    @Body(new ZodValidationPipe(adminUpdateAdCampaignSchema))
    body: AdminUpdateAdCampaignRequest,
    @Req() req: RequestWithId,
  ): Promise<AdCampaignDto> {
    return this.service.updateAdCampaign(admin, id, body, req.ip);
  }

  @Get("analytics/summary")
  @Roles("SUPER_ADMIN", "ANALYST")
  @ApiOperation({
    summary:
      "Tổng quan phân tích Admin (W09 — đọc 100% từ bảng tổng hợp analytics_daily_summary, không quét bảng raw lớn)",
  })
  async getAnalyticsSummary(
    @Query(new ZodValidationPipe(adminDaysWindowQuerySchema))
    query: AdminDaysWindowQuery,
  ): Promise<AdminAnalyticsSummaryDto> {
    return this.service.getAdminAnalyticsSummary(query.days);
  }

  @Post("analytics/recompute")
  @Roles("SUPER_ADMIN")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      "Tính lại idempotent bảng analytics_daily_summary cho ngày hôm nay (SUPER_ADMIN 2FA)",
  })
  async recomputeToday(): Promise<AnalyticsDailyPointDto> {
    return this.service.recomputeAnalyticsDay();
  }

  @Get("analytics/export")
  @Roles("SUPER_ADMIN", "ANALYST")
  @ApiOperation({
    summary:
      "Xuất CSV báo cáo phân tích tổng hợp ẩn danh (0 PII, thoát Formula Injection, ghi EXPORT_REPORT audit log)",
  })
  async exportAnalyticsCsv(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(adminDaysWindowQuerySchema))
    query: AdminDaysWindowQuery,
    @Req() req: RequestWithId,
  ): Promise<{ filename: string; csv: string }> {
    return this.service.exportAdminAnalyticsCsv(actor, query.days, req.ip);
  }
}

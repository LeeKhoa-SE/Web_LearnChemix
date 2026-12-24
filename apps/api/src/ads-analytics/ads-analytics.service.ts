import { createHash } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AdCampaignDto,
  AdPlacementDto,
  AdSlotCode as ContractAdSlotCode,
  AdminAnalyticsSummaryDto,
  AdminRevenueSummaryDto,
  AnalyticsDailyPointDto,
  RevenueDailyPointDto,
  ServedAdBannerDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  escapeExcelFormulaCell,
  getVietnamDateKey,
  type AdminCreateAdCampaignRequest,
  type AdminUpdateAdCampaignRequest,
  type AdminUpdateAdPlacementRequest,
  type RecordAdEventRequest,
} from "@learnchemix/shared-validation";
import {
  AdCampaignStatus,
  AdRevenueType,
  AdSlotCode,
  AdminAuditActionCode,
  PaymentTransactionStatus,
  SubscriptionPlanCode,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { ActiveGameService } from "../games/active-game.service";
import { MonetizationService } from "../monetization/monetization.service";
import { ActiveQuizService } from "../quizzes/active-quiz.service";
import { RedisService } from "../redis/redis.module";

const AD_DEDUP_TTL_SECONDS = 3600;

function toDateOnlyUtc(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function getVietnamDateKeysBack(days: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    keys.push(getVietnamDateKey(d));
  }
  return keys;
}

@Injectable()
export class AdsAnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auditLogService: AuditLogService,
    private readonly monetizationService: MonetizationService,
    private readonly activeGameService: ActiveGameService,
    private readonly activeQuizService: ActiveQuizService,
  ) {}

  /**
   * Server quyết định có trả quảng cáo giáo dục an toàn hay không (QD-23, lc-monetization):
   * - Trả null nếu người dùng có gói `adFree = true`.
   * - Trả null nếu người dùng đang chơi game hoặc làm Quiz (`ActiveGameGuard` / `QD-06`).
   * - Chỉ phục vụ đúng 3 slot hợp lệ, không script bên thứ ba.
   */
  async getServedAdForUser(
    user: AuthenticatedUser,
    slotCode: ContractAdSlotCode,
  ): Promise<ServedAdBannerDto | null> {
    const [{ plan }, hasActiveGame, hasActiveQuiz] = await Promise.all([
      this.monetizationService.getEffectivePlanForUser(user.userId),
      this.activeGameService.hasActiveGameSession(user.userId),
      this.activeQuizService.hasActiveQuizAttempt(user.userId),
    ]);

    if (plan.adFree || hasActiveGame || hasActiveQuiz) {
      return null;
    }

    const placement = await this.prisma.adPlacement.findUnique({
      where: { slotCode: slotCode as AdSlotCode },
    });
    if (!placement || !placement.isEnabled) {
      return null;
    }

    const todayDate = toDateOnlyUtc(getVietnamDateKey());
    const campaign = await this.prisma.adCampaign.findFirst({
      where: {
        placementId: placement.id,
        status: AdCampaignStatus.ACTIVE,
        startDate: { lte: todayDate },
        endDate: { gte: todayDate },
      },
      orderBy: { updatedAt: "desc" },
    });

    if (!campaign) {
      return null;
    }

    return {
      campaignId: campaign.id,
      placementId: placement.id,
      slotCode: placement.slotCode,
      sponsorName: campaign.sponsorName,
      bannerTitle: campaign.bannerTitle,
      bannerSubtitle: campaign.bannerSubtitle,
      targetUrl: campaign.targetUrl,
    };
  }

  /**
   * Ghi nhận IMPRESSION / CLICK chống đếm lặp theo giờ bằng Redis dedup key.
   * Doanh thu quảng cáo lưu ở cột `estimated_revenue_vnd` (tách biệt doanh thu gói thực thu).
   */
  async recordAdEvent(
    user: AuthenticatedUser,
    body: RecordAdEventRequest,
    ipAddress?: string,
  ): Promise<{ counted: boolean }> {
    const { plan } = await this.monetizationService.getEffectivePlanForUser(
      user.userId,
    );
    if (plan.adFree) {
      return { counted: false };
    }

    const campaign = await this.prisma.adCampaign.findUnique({
      where: { id: body.campaignId },
      include: { placement: true },
    });
    if (
      !campaign ||
      campaign.status !== AdCampaignStatus.ACTIVE ||
      !campaign.placement.isEnabled ||
      campaign.placement.slotCode !== (body.slotCode as AdSlotCode)
    ) {
      return { counted: false };
    }

    const actorHash = createHash("sha256")
      .update(`${user.userId}:${ipAddress ?? ""}`)
      .digest("hex")
      .slice(0, 16);
    const todayKey = getVietnamDateKey();
    const dedupKey = `ad:dedup:${body.eventType}:${campaign.id}:${actorHash}:${todayKey}`;
    const redisClient = this.redis.getClient();
    const acquired = await redisClient.set(
      dedupKey,
      "1",
      "EX",
      AD_DEDUP_TTL_SECONDS,
      "NX",
    );
    if (acquired !== "OK") {
      return { counted: false };
    }

    const metricDate = toDateOnlyUtc(todayKey);
    const impDelta = body.eventType === "IMPRESSION" ? 1 : 0;
    const clickDelta = body.eventType === "CLICK" ? 1 : 0;

    await this.prisma.$executeRaw`
      INSERT INTO revenue_daily_metrics (id, metric_date, campaign_id, placement_id, impressions, clicks, estimated_revenue_vnd)
      VALUES (
        gen_random_uuid(),
        ${metricDate}::date,
        ${campaign.id}::uuid,
        ${campaign.placementId}::uuid,
        ${impDelta},
        ${clickDelta},
        ROUND((${impDelta}::numeric * ${campaign.cpmVnd}::numeric) / 1000)::int
      )
      ON CONFLICT (metric_date, campaign_id, placement_id)
      DO UPDATE SET
        impressions = revenue_daily_metrics.impressions + ${impDelta},
        clicks = revenue_daily_metrics.clicks + ${clickDelta},
        estimated_revenue_vnd = ROUND(
          ((revenue_daily_metrics.impressions + ${impDelta})::numeric * ${campaign.cpmVnd}::numeric) / 1000
        )::int
    `;

    return { counted: true };
  }

  // ======================= ADMIN REVENUE & ADS (W17) =======================

  async getAdminRevenueSummary(
    days: number,
    canManageAdsAndPayments: boolean,
  ): Promise<AdminRevenueSummaryDto> {
    const dateKeys = getVietnamDateKeysBack(days);
    const firstDateKey = dateKeys[0]!;
    const startUtc = new Date(`${firstDateKey}T00:00:00.000+07:00`);
    const startDate = toDateOnlyUtc(firstDateKey);

    const [succeededTxs, adMetrics, placements, campaigns] = await Promise.all([
      this.prisma.paymentTransaction.findMany({
        where: {
          status: PaymentTransactionStatus.SUCCEEDED,
          paidAt: { gte: startUtc },
        },
        include: {
          subscription: {
            include: { plan: { select: { code: true } } },
          },
        },
      }),
      this.prisma.revenueDailyMetric.findMany({
        where: { metricDate: { gte: startDate } },
      }),
      this.prisma.adPlacement.findMany({
        include: {
          _count: {
            select: {
              campaigns: { where: { status: AdCampaignStatus.ACTIVE } },
            },
          },
        },
        orderBy: { slotCode: "asc" },
      }),
      this.prisma.adCampaign.findMany({
        include: {
          placement: { select: { slotCode: true } },
          dailyMetrics: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const subByDate = new Map<string, number>();
    let totalSub = 0;
    let studentSub = 0;
    let teacherSub = 0;
    for (const tx of succeededTxs) {
      totalSub += tx.amountVnd;
      if (tx.subscription.plan.code === SubscriptionPlanCode.STUDENT_PREMIUM) {
        studentSub += tx.amountVnd;
      } else if (tx.subscription.plan.code === SubscriptionPlanCode.TEACHER_PRO) {
        teacherSub += tx.amountVnd;
      }
      const key = getVietnamDateKey(tx.paidAt ?? tx.createdAt);
      subByDate.set(key, (subByDate.get(key) ?? 0) + tx.amountVnd);
    }

    const adByDate = new Map<
      string,
      { rev: number; imp: number; clicks: number }
    >();
    let totalAd = 0;
    for (const m of adMetrics) {
      totalAd += m.estimatedRevenueVnd;
      const key = m.metricDate.toISOString().slice(0, 10);
      const prev = adByDate.get(key) ?? { rev: 0, imp: 0, clicks: 0 };
      adByDate.set(key, {
        rev: prev.rev + m.estimatedRevenueVnd,
        imp: prev.imp + m.impressions,
        clicks: prev.clicks + m.clicks,
      });
    }

    const dailySeries: RevenueDailyPointDto[] = dateKeys.map((key) => {
      const ad = adByDate.get(key);
      return {
        metricDate: key,
        subscriptionRevenueVnd: subByDate.get(key) ?? 0,
        adRevenueVnd: ad?.rev ?? 0,
        impressions: ad?.imp ?? 0,
        clicks: ad?.clicks ?? 0,
      };
    });

    const placementDtos: AdPlacementDto[] = placements.map((p) => ({
      id: p.id,
      slotCode: p.slotCode,
      name: p.name,
      description: p.description,
      isEnabled: p.isEnabled,
      blockedInActiveStudy: true,
      activeCampaignCount: p._count.campaigns,
    }));

    const campaignDtos: AdCampaignDto[] = campaigns.map((c) => {
      const imp = c.dailyMetrics.reduce((s, m) => s + m.impressions, 0);
      const clicks = c.dailyMetrics.reduce((s, m) => s + m.clicks, 0);
      const rev = c.dailyMetrics.reduce((s, m) => s + m.estimatedRevenueVnd, 0);
      return {
        id: c.id,
        placementId: c.placementId,
        slotCode: c.placement.slotCode,
        sponsorName: c.sponsorName,
        revenueType: c.revenueType,
        bannerTitle: c.bannerTitle,
        bannerSubtitle: c.bannerSubtitle,
        targetUrl: c.targetUrl,
        startDate: c.startDate.toISOString().slice(0, 10),
        endDate: c.endDate.toISOString().slice(0, 10),
        cpmVnd: c.cpmVnd,
        status: c.status,
        totalImpressions: imp,
        totalClicks: clicks,
        estimatedRevenueVnd: rev,
      };
    });

    return {
      days,
      totalSubscriptionRevenueVnd: totalSub,
      totalAdRevenueVnd: totalAd,
      succeededTransactionsCount: succeededTxs.length,
      studentPremiumRevenueVnd: studentSub,
      teacherProRevenueVnd: teacherSub,
      dailySeries,
      placements: placementDtos,
      campaigns: campaignDtos,
      canManageAdsAndPayments,
    };
  }

  async updateAdPlacement(
    admin: AuthenticatedUser,
    placementId: string,
    body: AdminUpdateAdPlacementRequest,
    ipAddress?: string,
  ): Promise<AdPlacementDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.adPlacement.findUnique({
        where: { id: placementId },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy vị trí quảng cáo.",
        });
      }

      const saved = await tx.adPlacement.update({
        where: { id: placementId },
        data: {
          isEnabled: body.isEnabled,
          blockedInActiveStudy: true, // luôn khóa cứng theo QD-23
        },
        include: {
          _count: {
            select: {
              campaigns: { where: { status: AdCampaignStatus.ACTIVE } },
            },
          },
        },
      });

      await this.auditLogService.record(
        {
          adminUserId: admin.userId,
          actionCode: AdminAuditActionCode.UPDATE_AD_PLACEMENT,
          entityType: "ad_placements",
          entityId: placementId,
          beforeSnapshot: { isEnabled: existing.isEnabled },
          afterSnapshot: { isEnabled: body.isEnabled, reason: body.reason },
          ipAddress,
        },
        tx,
      );

      return saved;
    });

    return {
      id: updated.id,
      slotCode: updated.slotCode,
      name: updated.name,
      description: updated.description,
      isEnabled: updated.isEnabled,
      blockedInActiveStudy: true,
      activeCampaignCount: updated._count.campaigns,
    };
  }

  async createAdCampaign(
    admin: AuthenticatedUser,
    body: AdminCreateAdCampaignRequest,
    ipAddress?: string,
  ): Promise<AdCampaignDto> {
    const placement = await this.prisma.adPlacement.findUnique({
      where: { id: body.placementId },
    });
    if (!placement) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Vị trí quảng cáo không tồn tại.",
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.adCampaign.create({
        data: {
          placementId: body.placementId,
          sponsorName: body.sponsorName,
          revenueType: body.revenueType as AdRevenueType,
          bannerTitle: body.bannerTitle,
          bannerSubtitle: body.bannerSubtitle ?? null,
          targetUrl: body.targetUrl ?? null,
          startDate: toDateOnlyUtc(body.startDate),
          endDate: toDateOnlyUtc(body.endDate),
          cpmVnd: body.cpmVnd,
          status: body.status as AdCampaignStatus,
        },
        include: { placement: { select: { slotCode: true } } },
      });

      await this.auditLogService.record(
        {
          adminUserId: admin.userId,
          actionCode: AdminAuditActionCode.MANAGE_AD_CAMPAIGN,
          entityType: "ad_campaigns",
          entityId: row.id,
          beforeSnapshot: null,
          afterSnapshot: {
            slotCode: row.placement.slotCode,
            sponsorName: row.sponsorName,
            status: row.status,
            cpmVnd: row.cpmVnd,
          },
          ipAddress,
        },
        tx,
      );
      return row;
    });

    return {
      id: created.id,
      placementId: created.placementId,
      slotCode: created.placement.slotCode,
      sponsorName: created.sponsorName,
      revenueType: created.revenueType,
      bannerTitle: created.bannerTitle,
      bannerSubtitle: created.bannerSubtitle,
      targetUrl: created.targetUrl,
      startDate: created.startDate.toISOString().slice(0, 10),
      endDate: created.endDate.toISOString().slice(0, 10),
      cpmVnd: created.cpmVnd,
      status: created.status,
      totalImpressions: 0,
      totalClicks: 0,
      estimatedRevenueVnd: 0,
    };
  }

  async updateAdCampaign(
    admin: AuthenticatedUser,
    campaignId: string,
    body: AdminUpdateAdCampaignRequest,
    ipAddress?: string,
  ): Promise<AdCampaignDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.adCampaign.findUnique({
        where: { id: campaignId },
        include: { placement: { select: { slotCode: true } }, dailyMetrics: true },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy chiến dịch tài trợ.",
        });
      }

      const nextStart = body.startDate
        ? toDateOnlyUtc(body.startDate)
        : existing.startDate;
      const nextEnd = body.endDate
        ? toDateOnlyUtc(body.endDate)
        : existing.endDate;
      if (nextEnd < nextStart) {
        throw new BadRequestException({
          code: API_ERROR_CODES.VALIDATION_FAILED,
          message: "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.",
        });
      }

      const saved = await tx.adCampaign.update({
        where: { id: campaignId },
        data: {
          ...(body.sponsorName !== undefined
            ? { sponsorName: body.sponsorName }
            : {}),
          ...(body.bannerTitle !== undefined
            ? { bannerTitle: body.bannerTitle }
            : {}),
          ...(body.bannerSubtitle !== undefined
            ? { bannerSubtitle: body.bannerSubtitle }
            : {}),
          ...(body.targetUrl !== undefined ? { targetUrl: body.targetUrl } : {}),
          startDate: nextStart,
          endDate: nextEnd,
          ...(body.cpmVnd !== undefined ? { cpmVnd: body.cpmVnd } : {}),
          ...(body.status !== undefined
            ? { status: body.status as AdCampaignStatus }
            : {}),
        },
        include: { placement: { select: { slotCode: true } }, dailyMetrics: true },
      });

      await this.auditLogService.record(
        {
          adminUserId: admin.userId,
          actionCode: AdminAuditActionCode.MANAGE_AD_CAMPAIGN,
          entityType: "ad_campaigns",
          entityId: campaignId,
          beforeSnapshot: { status: existing.status, cpmVnd: existing.cpmVnd },
          afterSnapshot: {
            status: saved.status,
            cpmVnd: saved.cpmVnd,
            reason: body.reason,
          },
          ipAddress,
        },
        tx,
      );

      return saved;
    });

    const imp = updated.dailyMetrics.reduce((s, m) => s + m.impressions, 0);
    const clicks = updated.dailyMetrics.reduce((s, m) => s + m.clicks, 0);
    const rev = updated.dailyMetrics.reduce(
      (s, m) => s + m.estimatedRevenueVnd,
      0,
    );

    return {
      id: updated.id,
      placementId: updated.placementId,
      slotCode: updated.placement.slotCode,
      sponsorName: updated.sponsorName,
      revenueType: updated.revenueType,
      bannerTitle: updated.bannerTitle,
      bannerSubtitle: updated.bannerSubtitle,
      targetUrl: updated.targetUrl,
      startDate: updated.startDate.toISOString().slice(0, 10),
      endDate: updated.endDate.toISOString().slice(0, 10),
      cpmVnd: updated.cpmVnd,
      status: updated.status,
      totalImpressions: imp,
      totalClicks: clicks,
      estimatedRevenueVnd: rev,
    };
  }

  // ======================= ADMIN ANALYTICS (W09) =======================

  /**
   * Đọc 100% từ bảng tổng hợp `analytics_daily_summary` (không quét bảng raw lớn mỗi lần mở trang — lc-admin-ops).
   */
  async getAdminAnalyticsSummary(
    days: number,
  ): Promise<AdminAnalyticsSummaryDto> {
    const dateKeys = getVietnamDateKeysBack(days);
    const startDate = toDateOnlyUtc(dateKeys[0]!);

    const rows = await this.prisma.analyticsDailySummary.findMany({
      where: { metricDate: { gte: startDate } },
      orderBy: { metricDate: "asc" },
    });

    const rowMap = new Map(
      rows.map((r) => [r.metricDate.toISOString().slice(0, 10), r]),
    );

    let lastComputedAt: Date | null = null;
    for (const r of rows) {
      if (!lastComputedAt || r.computedAt > lastComputedAt) {
        lastComputedAt = r.computedAt;
      }
    }

    const dailySeries: AnalyticsDailyPointDto[] = dateKeys.map((key) => {
      const r = rowMap.get(key);
      return {
        metricDate: key,
        activeUsersCount: r?.activeUsersCount ?? 0,
        newUsersCount: r?.newUsersCount ?? 0,
        lessonsCompletedCount: r?.lessonsCompletedCount ?? 0,
        gamesCompletedCount: r?.gamesCompletedCount ?? 0,
        avgSessionMinutes: r ? Number(r.avgSessionMinutes) : 0,
        aiRequestsCount: r?.aiRequestsCount ?? 0,
        subscriptionRevenueVnd: r?.subscriptionRevenueVnd ?? 0,
        adRevenueVnd: r?.adRevenueVnd ?? 0,
        computedAt: r ? r.computedAt.toISOString() : new Date(0).toISOString(),
      };
    });

    const nonZeroSessionDays = dailySeries.filter(
      (d) => d.avgSessionMinutes > 0,
    );
    const avgSessionMinutes =
      nonZeroSessionDays.length > 0
        ? Number(
            (
              nonZeroSessionDays.reduce((s, d) => s + d.avgSessionMinutes, 0) /
              nonZeroSessionDays.length
            ).toFixed(2),
          )
        : 0;

    return {
      days,
      lastComputedAt: lastComputedAt ? lastComputedAt.toISOString() : null,
      totals: {
        activeUsersSum: dailySeries.reduce((s, d) => s + d.activeUsersCount, 0),
        newUsersSum: dailySeries.reduce((s, d) => s + d.newUsersCount, 0),
        lessonsCompletedSum: dailySeries.reduce(
          (s, d) => s + d.lessonsCompletedCount,
          0,
        ),
        gamesCompletedSum: dailySeries.reduce(
          (s, d) => s + d.gamesCompletedCount,
          0,
        ),
        aiRequestsSum: dailySeries.reduce((s, d) => s + d.aiRequestsCount, 0),
        avgSessionMinutes,
        subscriptionRevenueVnd: dailySeries.reduce(
          (s, d) => s + d.subscriptionRevenueVnd,
          0,
        ),
        adRevenueVnd: dailySeries.reduce((s, d) => s + d.adRevenueVnd, 0),
      },
      dailySeries,
    };
  }

  async recomputeAnalyticsDay(
    dateKey: string = getVietnamDateKey(),
  ): Promise<AnalyticsDailyPointDto> {
    const dayStartUtc = new Date(`${dateKey}T00:00:00.000+07:00`);
    const dayEndUtc = new Date(dayStartUtc.getTime() + 86_400_000);
    const metricDate = toDateOnlyUtc(dateKey);

    const [
      newUsersCount,
      activeUsersRows,
      lessonsCompletedCount,
      gamesCompletedCount,
      avgDurationRows,
      aiAgg,
      subAgg,
      adAgg,
    ] = await Promise.all([
      this.prisma.user.count({
        where: { createdAt: { gte: dayStartUtc, lt: dayEndUtc } },
      }),
      this.prisma.$queryRaw<Array<{ cnt: number }>>`
        SELECT COUNT(DISTINCT user_id)::int AS cnt FROM (
          SELECT user_id FROM xp_transactions WHERE created_at >= ${dayStartUtc} AND created_at < ${dayEndUtc}
          UNION
          SELECT user_id FROM game_sessions WHERE started_at >= ${dayStartUtc} AND started_at < ${dayEndUtc}
          UNION
          SELECT user_id FROM quiz_attempts WHERE started_at >= ${dayStartUtc} AND started_at < ${dayEndUtc}
        ) active_u
      `,
      this.prisma.userLessonProgress.count({
        where: { completedAt: { gte: dayStartUtc, lt: dayEndUtc } },
      }),
      this.prisma.gameSession.count({
        where: {
          status: "COMPLETED",
          completedAt: { gte: dayStartUtc, lt: dayEndUtc },
        },
      }),
      this.prisma.$queryRaw<Array<{ avg_min: number | null }>>`
        SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - started_at)) / 60.0)::numeric, 2)::float AS avg_min
        FROM game_sessions
        WHERE status = 'COMPLETED'
          AND completed_at >= ${dayStartUtc}
          AND completed_at < ${dayEndUtc}
      `,
      this.prisma.aiUsageQuota.aggregate({
        where: { usageDate: metricDate },
        _sum: { requestCount: true },
      }),
      this.prisma.paymentTransaction.aggregate({
        where: {
          status: PaymentTransactionStatus.SUCCEEDED,
          paidAt: { gte: dayStartUtc, lt: dayEndUtc },
        },
        _sum: { amountVnd: true },
      }),
      this.prisma.revenueDailyMetric.aggregate({
        where: { metricDate },
        _sum: { estimatedRevenueVnd: true },
      }),
    ]);

    const activeUsersCount = activeUsersRows[0]?.cnt ?? 0;
    const avgSessionMinutes = Number(avgDurationRows[0]?.avg_min ?? 0);
    const aiRequestsCount = aiAgg._sum.requestCount ?? 0;
    const subscriptionRevenueVnd = subAgg._sum.amountVnd ?? 0;
    const adRevenueVnd = adAgg._sum.estimatedRevenueVnd ?? 0;

    const saved = await this.prisma.analyticsDailySummary.upsert({
      where: { metricDate },
      update: {
        activeUsersCount,
        newUsersCount,
        lessonsCompletedCount,
        gamesCompletedCount,
        avgSessionMinutes,
        aiRequestsCount,
        subscriptionRevenueVnd,
        adRevenueVnd,
        computedAt: new Date(),
      },
      create: {
        metricDate,
        activeUsersCount,
        newUsersCount,
        lessonsCompletedCount,
        gamesCompletedCount,
        avgSessionMinutes,
        aiRequestsCount,
        subscriptionRevenueVnd,
        adRevenueVnd,
      },
    });

    return {
      metricDate: dateKey,
      activeUsersCount: saved.activeUsersCount,
      newUsersCount: saved.newUsersCount,
      lessonsCompletedCount: saved.lessonsCompletedCount,
      gamesCompletedCount: saved.gamesCompletedCount,
      avgSessionMinutes: Number(saved.avgSessionMinutes),
      aiRequestsCount: saved.aiRequestsCount,
      subscriptionRevenueVnd: saved.subscriptionRevenueVnd,
      adRevenueVnd: saved.adRevenueVnd,
      computedAt: saved.computedAt.toISOString(),
    };
  }

  /**
   * Xuất CSV tổng hợp ẩn danh (0 PII, chống Formula Injection, bắt buộc ghi audit log EXPORT_REPORT).
   */
  async exportAdminAnalyticsCsv(
    actor: AuthenticatedUser,
    days: number,
    ipAddress?: string,
  ): Promise<{ filename: string; csv: string }> {
    const summary = await this.getAdminAnalyticsSummary(days);
    const headers = [
      "metric_date",
      "active_users_count",
      "new_users_count",
      "lessons_completed_count",
      "games_completed_count",
      "avg_session_minutes",
      "ai_requests_count",
      "subscription_revenue_vnd_actual",
      "ad_revenue_vnd_estimated",
    ];
    const lines = [headers.join(",")];
    for (const row of summary.dailySeries) {
      lines.push(
        [
          escapeExcelFormulaCell(row.metricDate),
          row.activeUsersCount,
          row.newUsersCount,
          row.lessonsCompletedCount,
          row.gamesCompletedCount,
          row.avgSessionMinutes,
          row.aiRequestsCount,
          row.subscriptionRevenueVnd,
          row.adRevenueVnd,
        ].join(","),
      );
    }

    await this.auditLogService.record({
      adminUserId: actor.userId,
      actionCode: AdminAuditActionCode.EXPORT_REPORT,
      entityType: "analytics_daily_summary",
      entityId: actor.userId,
      beforeSnapshot: null,
      afterSnapshot: {
        days,
        rowsExported: summary.dailySeries.length,
        anonymized: true,
      },
      ipAddress,
    });

    return {
      filename: `learnchemix-analytics-${days}d-${getVietnamDateKey()}.csv`,
      csv: lines.join("\n"),
    };
  }
}

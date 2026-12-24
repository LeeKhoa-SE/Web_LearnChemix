import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { Prisma, QuotaFeatureCode } from "@prisma/client";
import { PrismaService } from "../database/database.module";

interface QuotaRowResult {
  used_count: number;
}

@Injectable()
export class QuotasService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tăng bộ đếm hạn mức nguyên tử trên bảng `feature_usage_quotas` trong cùng transaction.
   * Chịu được tải đồng thời (10 request song song tuyệt đối không vượt hạn mức).
   * `limit = -1` nghĩa là không giới hạn (vẫn ghi nhận thống kê sử dụng).
   */
  async consumeQuotaTx(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      featureCode: QuotaFeatureCode;
      periodKey: string;
      limit: number;
      exceededMessage: string;
    },
  ): Promise<number> {
    if (params.limit === -1) {
      const rows = await tx.$queryRaw<QuotaRowResult[]>`
        INSERT INTO feature_usage_quotas (id, user_id, feature_code, period_key, used_count, updated_at)
        VALUES (gen_random_uuid(), ${params.userId}::uuid, ${params.featureCode}::"QuotaFeatureCode", ${params.periodKey}, 1, NOW())
        ON CONFLICT (user_id, feature_code, period_key)
        DO UPDATE SET
          used_count = feature_usage_quotas.used_count + 1,
          updated_at = NOW()
        RETURNING used_count
      `;
      return rows[0]?.used_count ?? 1;
    }

    if (params.limit <= 0) {
      throw new HttpException(
        {
          code: API_ERROR_CODES.QUOTA_EXCEEDED,
          message: params.exceededMessage,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const rows = await tx.$queryRaw<QuotaRowResult[]>`
      INSERT INTO feature_usage_quotas (id, user_id, feature_code, period_key, used_count, updated_at)
      VALUES (gen_random_uuid(), ${params.userId}::uuid, ${params.featureCode}::"QuotaFeatureCode", ${params.periodKey}, 1, NOW())
      ON CONFLICT (user_id, feature_code, period_key)
      DO UPDATE SET
        used_count = feature_usage_quotas.used_count + 1,
        updated_at = NOW()
      WHERE feature_usage_quotas.used_count < ${params.limit}
      RETURNING used_count
    `;

    if (rows.length === 0) {
      throw new HttpException(
        {
          code: API_ERROR_CODES.QUOTA_EXCEEDED,
          message: params.exceededMessage,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return rows[0]!.used_count;
  }

  /**
   * Đồng bộ bộ đếm khi người dùng lưu trữ/xóa mềm bộ Quiz tự soạn (CUSTOM_QUIZ_TOTAL)
   * hoặc điều chỉnh giảm an toàn không bao giờ âm.
   */
  async decrementQuotaTx(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      featureCode: QuotaFeatureCode;
      periodKey: string;
    },
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE feature_usage_quotas
      SET used_count = GREATEST(0, used_count - 1), updated_at = NOW()
      WHERE user_id = ${params.userId}::uuid
        AND feature_code = ${params.featureCode}::"QuotaFeatureCode"
        AND period_key = ${params.periodKey}
    `;
  }

  async getQuotaCount(params: {
    userId: string;
    featureCode: QuotaFeatureCode;
    periodKey: string;
  }): Promise<number> {
    const row = await this.prisma.featureUsageQuota.findUnique({
      where: {
        userId_featureCode_periodKey: {
          userId: params.userId,
          featureCode: params.featureCode,
          periodKey: params.periodKey,
        },
      },
      select: { usedCount: true },
    });
    return row?.usedCount ?? 0;
  }
}

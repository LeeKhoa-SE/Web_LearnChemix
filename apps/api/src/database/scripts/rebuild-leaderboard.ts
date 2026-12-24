import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import {
  encodeLeaderboardScore,
  getGlobalAllLeaderboardKey,
  getGlobalWeeklyLeaderboardKey,
  getVietnamIsoWeekInfo,
} from "@learnchemix/shared-validation";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, UserStatus } from "@prisma/client";
import Redis from "ioredis";
import { Pool } from "pg";

function loadMonorepoEnv(): void {
  for (const candidate of [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
  ]) {
    if (existsSync(candidate)) {
      loadEnv({ path: candidate });
    }
  }
}

interface WeeklyRow {
  user_id: string;
  weekly_xp: number;
  last_achieved_at: Date;
}

async function main(): Promise<void> {
  loadMonorepoEnv();
  const databaseUrl = process.env["DATABASE_URL"];
  const redisUrl = process.env["REDIS_URL"] ?? "redis://localhost:6379";
  if (!databaseUrl) {
    throw new Error("Thiếu biến môi trường DATABASE_URL.");
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  const redis = new Redis(redisUrl);

  try {
    const { periodKey, weekStartUtc, weekEndUtc } = getVietnamIsoWeekInfo();
    const allKey = getGlobalAllLeaderboardKey();
    const weeklyKey = getGlobalWeeklyLeaderboardKey(periodKey);
    const tmpAllKey = `${allKey}:cli:${Date.now()}`;
    const tmpWeeklyKey = `${weeklyKey}:cli:${Date.now()}`;

    const eligibleStreaks = await prisma.userStreak.findMany({
      where: {
        totalXp: { gt: 0 },
        user: {
          status: UserStatus.ACTIVE,
          termsAcceptedAt: { not: null },
          OR: [
            { preferences: null },
            { preferences: { showOnGlobalLeaderboard: true } },
          ],
        },
      },
      select: { userId: true, totalXp: true, updatedAt: true },
    });

    if (eligibleStreaks.length > 0) {
      const args: Array<number | string> = [];
      for (const r of eligibleStreaks) {
        args.push(encodeLeaderboardScore(r.totalXp, r.updatedAt.getTime()), r.userId);
      }
      await redis.zadd(tmpAllKey, ...args);
      await redis.rename(tmpAllKey, allKey);
    } else {
      await redis.del(allKey);
    }

    const weeklyRows = await prisma.$queryRaw<WeeklyRow[]>`
      SELECT
        t.user_id,
        SUM(t.xp_delta)::int AS weekly_xp,
        MAX(t.created_at) AS last_achieved_at
      FROM xp_transactions t
      INNER JOIN users u ON u.id = t.user_id
      LEFT JOIN user_preferences p ON p.user_id = u.id
      WHERE t.created_at >= ${weekStartUtc}
        AND t.created_at < ${weekEndUtc}
        AND u.status = 'ACTIVE'
        AND u.terms_accepted_at IS NOT NULL
        AND COALESCE(p.show_on_global_leaderboard, true) = true
      GROUP BY t.user_id
      HAVING SUM(t.xp_delta) > 0
    `;

    if (weeklyRows.length > 0) {
      const args: Array<number | string> = [];
      for (const r of weeklyRows) {
        args.push(
          encodeLeaderboardScore(r.weekly_xp, new Date(r.last_achieved_at).getTime()),
          r.user_id,
        );
      }
      await redis.zadd(tmpWeeklyKey, ...args);
      await redis.rename(tmpWeeklyKey, weeklyKey);
    } else {
      await redis.del(weeklyKey);
    }

    console.warn(
      `[leaderboard:rebuild] Thành công: ${eligibleStreaks.length} user (all-time), ${weeklyRows.length} user (tuần ${periodKey}).`,
    );
  } finally {
    await redis.quit();
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(
    "[leaderboard:rebuild] Lỗi:",
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});

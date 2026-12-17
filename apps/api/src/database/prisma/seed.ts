import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

/**
 * Script seed nền móng (idempotent).
 * Dữ liệu nghiệp vụ giả (khối lớp, vai trò, bài học demo) sẽ được bổ sung từ GĐ1.
 */
async function main(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("Thiếu DATABASE_URL để chạy seed.");
  }

  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    await prisma.$queryRaw`SELECT 1`;
    console.warn("[seed] Nền móng database đã sẵn sàng (chưa có bảng nghiệp vụ ở lát 0.1).");
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("[seed] Thất bại:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});

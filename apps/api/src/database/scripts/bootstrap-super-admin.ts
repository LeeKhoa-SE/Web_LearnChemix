import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, RoleCode, UserStatus } from "@prisma/client";
import { Pool } from "pg";
import { z } from "@learnchemix/shared-validation";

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

const argsSchema = z.object({
  authUserId: z.string().uuid("auth-user-id phải là UUID hợp lệ từ Supabase Auth"),
  email: z.string().email("email không hợp lệ").transform((v) => v.trim().toLowerCase()),
  displayName: z.string().trim().min(2).max(100),
});

function parseCliArgs(argv: string[]): z.infer<typeof argsSchema> {
  const map = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg?.startsWith("--")) {
      const key = arg.slice(2);
      const val = argv[i + 1];
      if (val && !val.startsWith("--")) {
        map.set(key, val);
        i += 1;
      }
    }
  }

  return argsSchema.parse({
    authUserId: map.get("auth-user-id"),
    email: map.get("email"),
    displayName: map.get("display-name") ?? "Quản trị viên hệ thống",
  });
}

/**
 * Script chạy tay để tạo/gán SUPER_ADMIN đầu tiên theo lc-auth-rbac (KHÔNG có HTTP endpoint).
 * Cách dùng:
 *   pnpm --filter @learnchemix/api admin:bootstrap -- --auth-user-id <SUPABASE_UUID> --email <EMAIL> --display-name "Tên hiển thị"
 */
async function main(): Promise<void> {
  loadMonorepoEnv();

  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("Thiếu DATABASE_URL.");
  }

  const parsed = parseCliArgs(process.argv.slice(2));
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const superAdminRole = await tx.role.findUnique({
        where: { code: RoleCode.SUPER_ADMIN },
      });
      if (!superAdminRole) {
        throw new Error("Chưa seed bảng roles. Hãy chạy `pnpm db:seed` trước.");
      }

      const user = await tx.user.upsert({
        where: { authUserId: parsed.authUserId },
        update: {
          displayName: parsed.displayName,
          status: UserStatus.ACTIVE,
        },
        create: {
          authUserId: parsed.authUserId,
          email: parsed.email,
          displayName: parsed.displayName,
          status: UserStatus.ACTIVE,
        },
      });

      await tx.userPreference.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id },
      });

      await tx.userRole.upsert({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: superAdminRole.id,
          },
        },
        update: {},
        create: {
          userId: user.id,
          roleId: superAdminRole.id,
          assignedBy: null,
        },
      });

      return user.id;
    });

    console.warn(
      `[admin:bootstrap] Đã gán vai trò SUPER_ADMIN thành công cho userId=${result}. Hãy bật 2FA (TOTP) trên tài khoản trước khi truy cập /admin.`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "[admin:bootstrap] Thất bại:",
    error instanceof Error ? error.message : String(error),
  );
  process.exit(1);
});

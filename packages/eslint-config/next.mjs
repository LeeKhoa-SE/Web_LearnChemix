import { createBaseConfig } from "./base.mjs";

/**
 * Cấu hình ESLint cho Next.js web app:
 * Bắt buộc tách ranh giới — cấm web import trực tiếp từ backend hoặc Prisma.
 */
export function createNextConfig(ignores = []) {
  return [
    ...createBaseConfig(ignores),
    {
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@learnchemix/api", "@learnchemix/api/*", "**/apps/api/**"],
                message:
                  "Web app không được import code từ apps/api. Hãy dùng @learnchemix/api-contracts.",
              },
              {
                group: ["prisma", "@prisma/client", "@prisma/client/*"],
                message:
                  "Web app không được truy cập DB hoặc import Prisma trực tiếp.",
              },
            ],
          },
        ],
      },
    },
  ];
}

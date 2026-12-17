import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Cấu hình ESLint nền cho toàn bộ monorepo LearnChemix.
 * Cấm `any`, cấm biến thừa, cảnh báo `console.log`.
 */
export function createBaseConfig(ignores = []) {
  return tseslint.config(
    {
      ignores: [
        "**/node_modules/**",
        "**/dist/**",
        "**/.next/**",
        "**/coverage/**",
        ...ignores,
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      rules: {
        "@typescript-eslint/no-explicit-any": "error",
        "@typescript-eslint/no-unused-vars": [
          "error",
          { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
        ],
        "no-console": ["warn", { allow: ["warn", "error"] }],
      },
    },
  );
}

import { createBaseConfig } from "./base.mjs";

/**
 * Cấu hình ESLint cho các dịch vụ backend NestJS (api, worker).
 */
export function createNestConfig(ignores = []) {
  return createBaseConfig(ignores);
}

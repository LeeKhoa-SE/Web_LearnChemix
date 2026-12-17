import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
      "@learnchemix/ui": resolve(__dirname, "../../packages/ui/src/index.ts"),
      "@learnchemix/api-contracts": resolve(
        __dirname,
        "../../packages/api-contracts/src/index.ts",
      ),
      "@learnchemix/shared-validation": resolve(
        __dirname,
        "../../packages/shared-validation/src/index.ts",
      ),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});

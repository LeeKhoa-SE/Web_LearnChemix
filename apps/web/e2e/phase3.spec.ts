import { expect, test } from "@playwright/test";

const PHASE_3_ROUTES = [
  "/groups/00000000-0000-4000-8000-000000000001",
  "/groups/00000000-0000-4000-8000-000000000001/rooms/00000000-0000-4000-8000-000000000002",
  "/admin/reports",
  "/admin/users/00000000-0000-4000-8000-000000000001",
  "/admin/revenue",
  "/admin/analytics",
] as const;

test.describe("Giai đoạn 3 — Nhóm Realtime, Hỗ trợ/Kiểm duyệt, Doanh thu & Phân tích (1440 & 360)", () => {
  for (const route of PHASE_3_ROUTES) {
    test(`Route ${route} hiển thị sạch, 0 lỗi console, 0 tràn ngang, 0 quảng cáo`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => consoleErrors.push(err.message));

      await page.goto(route, { waitUntil: "networkidle" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      expect(await page.locator("[data-ad-slot]").count()).toBe(0);
      expect(consoleErrors).toEqual([]);
    });
  }
});

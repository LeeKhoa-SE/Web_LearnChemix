import { expect, test } from "@playwright/test";

const SLICE_22_ROUTES = [
  "/groups",
  "/groups/join",
  "/teacher",
  "/teacher/assign",
] as const;

test.describe("Lát 2.2 — Nhóm học & Không gian Giáo viên (Desktop 1440 & Mobile 360)", () => {
  for (const route of SLICE_22_ROUTES) {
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

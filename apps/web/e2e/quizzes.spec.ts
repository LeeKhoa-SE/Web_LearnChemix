import { expect, test } from "@playwright/test";

const QUIZ_ROUTES = [
  "/quizzes",
  "/quizzes/generate",
  "/quizzes/create",
  "/admin/question-bank",
] as const;

test.describe("Lát 2.1 — Bộ Quiz & Ngân hàng câu hỏi (Desktop 1440 & Mobile 360)", () => {
  for (const route of QUIZ_ROUTES) {
    test(`Route ${route} tải sạch, 0 lỗi console, 0 tràn ngang, 0 quảng cáo`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("pageerror", (err) => {
        consoleErrors.push(err.message);
      });

      await page.goto(route, { waitUntil: "networkidle" });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);

      // Bất biến 7 & QD-23: Tuyệt đối không đặt slot quảng cáo trên các trang Quiz / Admin
      const adCount = await page.locator("[data-ad-slot]").count();
      expect(adCount).toBe(0);

      expect(consoleErrors).toEqual([]);
    });
  }
});

import { expect, test } from "@playwright/test";

test("route Trợ lý Hóa học AI /ai-tutor bảo vệ sạch, 0 lỗi console, không tràn ngang", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const response = await page.goto("/ai-tutor", { waitUntil: "networkidle" });
  expect(response?.status()).toBe(200);
  await expect(
    page.getByText(/Đăng nhập để trò chuyện với Trợ lý Hóa học AI/i).first(),
  ).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

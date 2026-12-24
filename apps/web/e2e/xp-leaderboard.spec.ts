import { expect, test } from "@playwright/test";

const XP_ROUTES = [
  {
    path: "/dashboard",
    heading: /Đăng nhập để xem Tổng quan học tập & Chuỗi ngày học/i,
  },
  {
    path: "/leaderboard",
    heading: /Đăng nhập để xem Bảng xếp hạng Hóa học toàn server/i,
  },
];

test("các route Tổng quan W01 và Bảng xếp hạng W21 bảo vệ sạch, 0 lỗi console, không tràn ngang", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  for (const route of XP_ROUTES) {
    const response = await page.goto(route.path, { waitUntil: "networkidle" });
    expect(response?.status(), `HTTP status cho ${route.path}`).toBe(200);
    await expect(page.getByText(route.heading).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Không tràn ngang tại ${route.path}`).toBeLessThanOrEqual(
      1,
    );
  }

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

import { expect, test } from "@playwright/test";

const GAME_ROUTES = [
  {
    path: "/games",
    heading: /Đăng nhập để vào Sảnh trò chơi mô phỏng thí nghiệm/i,
  },
  {
    path: "/games/11111111-1111-4111-8111-111111111111/play",
    heading: /Vui lòng đăng nhập để chơi trò chơi mô phỏng/i,
  },
  {
    path: "/games/sessions/11111111-1111-4111-8111-111111111111/result",
    heading: /Đăng nhập để xem kết quả phiên chơi/i,
  },
  {
    path: "/admin/games",
    heading: /Không đủ quyền truy cập Quản lý trò chơi/i,
  },
  {
    path: "/admin/games/new",
    heading: /Không đủ quyền biên tập trò chơi/i,
  },
];

test("các route Game mô phỏng và Admin CMS trò chơi bảo vệ đúng trạng thái, 0 lỗi console, không tràn ngang", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  for (const route of GAME_ROUTES) {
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

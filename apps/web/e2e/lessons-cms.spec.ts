import { expect, test } from "@playwright/test";

const LESSON_AND_CMS_ROUTES = [
  { path: "/lessons", heading: /Đăng nhập để mở thư viện bài học lớp 8–12/i },
  {
    path: "/lessons/demo-bao-toan-khoi-luong-va-mol-khi-lop-8",
    heading: /Vui lòng đăng nhập để xem chi tiết bài học/i,
  },
  {
    path: "/lessons/demo-bao-toan-khoi-luong-va-mol-khi-lop-8/read",
    heading: /Bạn cần đăng nhập để đọc bài học/i,
  },
  {
    path: "/admin/content",
    heading: /Không đủ quyền truy cập Quản lý học liệu/i,
  },
  {
    path: "/admin/content/new",
    heading: /Không có quyền biên tập học liệu/i,
  },
];

test("các route Bài học và Admin CMS hiển thị trạng thái bảo vệ sạch, 0 lỗi console, không tràn ngang", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  for (const route of LESSON_AND_CMS_ROUTES) {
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

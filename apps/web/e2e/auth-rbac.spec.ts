import { expect, test } from "@playwright/test";

const AUTH_ROUTES = [
  { path: "/login", heading: /Chào mừng bạn quay lại/i },
  { path: "/register", heading: /Tạo tài khoản LearnChemix/i },
  { path: "/forgot-password", heading: /Khôi phục mật khẩu/i },
  {
    path: "/parental-consent/verify",
    heading: /Xác nhận đồng ý của Phụ huynh/i,
  },
  { path: "/account", heading: /Bạn chưa đăng nhập/i },
  {
    path: "/admin/users",
    heading: /Không đủ quyền truy cập Quản lý người dùng/i,
  },
  {
    path: "/admin/roles",
    heading: /Không có quyền truy cập Vai trò & Bảo mật/i,
  },
];

test("các trang Auth, Xác nhận phụ huynh, Tài khoản và Admin bảo vệ đúng trạng thái, 0 lỗi console, không tràn ngang", async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  for (const route of AUTH_ROUTES) {
    const response = await page.goto(route.path, { waitUntil: "networkidle" });
    expect(response?.status(), `HTTP status cho ${route.path}`).toBe(200);

    await expect(
      page.getByText(route.heading).first(),
      `Nội dung chính cho ${route.path}`,
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `Không tràn ngang tại ${route.path}`).toBeLessThanOrEqual(
      1,
    );
  }

  // Kiểm tra tương tác chuyển tab Học sinh / Giáo viên trên /register
  await page.goto("/register", { waitUntil: "networkidle" });
  await page.getByLabel(/Ngày sinh/i).fill("2012-06-15");
  await expect(
    page.getByText(/Lưu ý dành cho học sinh dưới 16 tuổi/i),
  ).toBeVisible();

  await page.getByRole("tab", { name: /Giáo viên Hóa học/i }).click();
  await expect(page.getByLabel(/Tên trường đang công tác/i)).toBeVisible();

  await page.screenshot({
    path: testInfo.outputPath(`register-${testInfo.project.name}.png`),
    fullPage: true,
  });

  await page.goto("/login", { waitUntil: "networkidle" });
  await page.screenshot({
    path: testInfo.outputPath(`login-${testInfo.project.name}.png`),
    fullPage: true,
  });

  expect(consoleErrors, "Không có lỗi console").toEqual([]);
  expect(pageErrors, "Không có lỗi runtime JS").toEqual([]);
});

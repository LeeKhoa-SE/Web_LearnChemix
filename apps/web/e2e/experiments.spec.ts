import { expect, test } from "@playwright/test";

const EXPERIMENT_ROUTES = [
  {
    path: "/experiments",
    heading: /Đăng nhập để mở phòng thí nghiệm Hóa học 2D/i,
  },
  {
    path: "/experiments/demo-zinc-tac-dung-hydrochloric-acid-lop-8",
    heading: /Vui lòng đăng nhập để thực hành thí nghiệm 2D/i,
  },
  {
    path: "/admin/content/experiments/new",
    heading: /Không đủ quyền biên tập thí nghiệm/i,
  },
];

test("các route Thí nghiệm 2D và Admin CMS thí nghiệm hiển thị trạng thái bảo vệ sạch, 0 lỗi console, không tràn ngang", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  for (const route of EXPERIMENT_ROUTES) {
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

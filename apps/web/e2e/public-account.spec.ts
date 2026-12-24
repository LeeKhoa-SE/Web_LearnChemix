import { expect, test } from "@playwright/test";

test("các trang công khai Trợ giúp W14, Chính sách W27 và Tài khoản W15 hiển thị sạch, 0 quảng cáo, không tràn ngang", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // 1. W14 /help
  await page.goto("/help", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /Chúng mình có thể giúp gì cho bạn/i }),
  ).toBeVisible();
  await expect(page.locator("[data-ad-slot]")).toHaveCount(0);
  const helpOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(helpOverflow).toBe(false);

  // Thử tìm kiếm rỗng trên FAQ
  await page
    .getByLabel(/Tìm kiếm câu hỏi thường gặp/i)
    .fill("khong-co-ket-qua-xyz");
  await expect(
    page.getByText(/Không tìm thấy câu hỏi phù hợp/i),
  ).toBeVisible();

  // 2. W27 /privacy
  await page.goto("/privacy", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", {
      name: /Chính sách quyền riêng tư, Điều khoản & An toàn học sinh/i,
    }),
  ).toBeVisible();
  await expect(page.getByText(/Tổng đài 111/i).first()).toBeVisible();
  await expect(page.locator("[data-ad-slot]")).toHaveCount(0);
  const privacyOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(privacyOverflow).toBe(false);

  // 3. W15 /account (chưa đăng nhập -> ForbiddenState sạch sẽ)
  await page.goto("/account", { waitUntil: "networkidle" });
  await expect(page.getByText(/Bạn chưa đăng nhập/i)).toBeVisible();
  await expect(page.locator("[data-ad-slot]")).toHaveCount(0);
  const accountOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(accountOverflow).toBe(false);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

import { expect, test } from "@playwright/test";

test.describe("Lát 2.3 — Bảng giá (W35), Trang return & Kho tài liệu (W36)", () => {
  test("W35 /pricing tải bảng giá thật từ DB, đổi chu kỳ tháng/năm -10%, không lỗi console & không tràn ngang", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/pricing");
    await expect(
      page.getByRole("heading", { name: /Nâng cấp Premium/i }),
    ).toBeVisible();
    await expect(page.getByText("49.000 đ")).toBeVisible();
    await expect(page.getByText("79.000 đ")).toBeVisible();

    await page.getByRole("button", { name: /Theo năm/i }).click();
    await expect(page.getByText("529.200 đ")).toBeVisible();
    await expect(page.getByText("853.200 đ")).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test("W36 /lessons/resources chặn người chưa đăng nhập gọn gàng (ForbiddenState) và không tràn ngang", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/lessons/resources");
    await expect(
      page.getByRole("heading", { name: /Đăng nhập để mở Kho tài liệu/i }),
    ).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test("/pricing/return yêu cầu đăng nhập (chống giả mạo query URL) và không lỗi console", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/pricing/return?txnRef=LC-VNPAY-FAKE-123&status=SUCCEEDED");
    await expect(
      page.getByRole("heading", {
        name: /Đăng nhập để kiểm tra trạng thái giao dịch/i,
      }),
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

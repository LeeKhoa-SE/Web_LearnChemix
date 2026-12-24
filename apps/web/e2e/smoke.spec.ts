import { expect, test } from "@playwright/test";

test("trang chủ W00 hiển thị sạch, tải lộ trình thật, kết nối API thành công và không tràn ngang", async ({
  page,
}, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedResponses: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.goto("/", { waitUntil: "networkidle" });

  await expect(
    page.getByRole("heading", { name: /Khám phá Hóa học/i }),
  ).toBeVisible();
  await expect(page.getByText("LearnChemix").first()).toBeVisible();
  await expect(
    page.getByText(/Trạng thái hệ thống: Đang hoạt động/i),
  ).toBeVisible();
  await expect(page.getByText(/Asia\/Ho_Chi_Minh/i)).toBeVisible();
  await expect(page.locator("[data-ad-slot]")).toHaveCount(0);

  const primaryCta = page.getByRole("link", { name: /Bắt đầu học miễn phí/i });
  await expect(primaryCta).toBeVisible();
  const box = await primaryCta.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  await page.screenshot({
    path: testInfo.outputPath(`${testInfo.project.name}.png`),
    fullPage: true,
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
});

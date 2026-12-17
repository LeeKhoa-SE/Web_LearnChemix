import { expect, test } from "@playwright/test";

test("trang chủ hiển thị sạch, kết nối API thành công và không tràn ngang", async ({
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
    page.getByRole("heading", { name: /Nền tảng học Hóa học/i }),
  ).toBeVisible();
  await expect(page.getByText("LearnChemix", { exact: true })).toBeVisible();
  await expect(page.getByText("Đang hoạt động")).toBeVisible();
  await expect(page.getByText("learnchemix-api")).toBeVisible();
  await expect(page.getByText("Asia/Ho_Chi_Minh")).toBeVisible();

  const primaryButton = page.getByRole("button", { name: "Sẵn sàng GĐ1" });
  await expect(primaryButton).toBeVisible();
  const box = await primaryButton.boundingBox();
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

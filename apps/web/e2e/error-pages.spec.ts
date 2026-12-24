import { expect, test } from "@playwright/test";

test("trang 404 hiển thị đúng tiếng Việt, responsive, accessible, 0 quảng cáo và quay về trang chủ được", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (
        text.includes(
          "Failed to load resource: the server responded with a status of 404",
        )
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const response = await page.goto(
    "/duong-dan-khong-ton-tai-learnchemix-404",
    { waitUntil: "networkidle" },
  );
  expect(response?.status()).toBe(404);

  await expect(page.getByRole("main")).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /Không tìm thấy trang bạn yêu cầu/i,
    }),
  ).toBeVisible();
  await expect(page.getByText(/Mã lỗi 404/i)).toBeVisible();

  const bodyText = await page.locator("body").innerText();
  for (const leak of [
    "NEXT_NOT_FOUND",
    "TypeError",
    "ReferenceError",
    "DATABASE_URL",
    "at Object.",
  ]) {
    expect(bodyText).not.toContain(leak);
  }

  await expect(page.locator("[data-ad-slot]")).toHaveCount(0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  const homeLink = page.getByRole("link", { name: /Về trang chủ/i });
  await expect(homeLink).toBeVisible();
  await expect(homeLink).toHaveAttribute("href", "/");
  const homeBox = await homeLink.boundingBox();
  expect(homeBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  const lessonsLink = page.getByRole("link", { name: /Khám phá bài học/i });
  await expect(lessonsLink).toBeVisible();
  const lessonsBox = await lessonsLink.boundingBox();
  expect(lessonsBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await homeLink.focus();
  await expect(homeLink).toBeFocused();

  await homeLink.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: /Khám phá Hóa học/i }),
  ).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

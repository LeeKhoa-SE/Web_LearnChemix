import { expect, test } from "@playwright/test";

test("trang Design System hiển thị đủ component, trạng thái, tương tác RBAC và không tràn ngang", async ({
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

  await page.goto("/design-system", { waitUntil: "networkidle" });

  await expect(
    page.getByRole("heading", {
      name: /LearnChemix Web Design System & Component Nền/i,
    }),
  ).toBeVisible();

  // Kiểm tra đầy đủ 5 trạng thái bắt buộc
  await expect(page.getByText("Đang tải bài học Hóa học...")).toBeVisible();
  await expect(page.getByText("Bạn chưa tham gia nhóm học nào")).toBeVisible();
  await expect(page.getByText("Mất kết nối tới máy chủ")).toBeVisible();
  await expect(
    page.getByText("Khu vực dành riêng cho Giáo viên đã xác minh"),
  ).toBeVisible();
  await expect(
    page.getByText("Trợ lý Hóa học AI tạm thời bị khóa"),
  ).toBeVisible();

  // Kiểm tra SafeAdBanner ẩn khi bật chế độ Premium
  await expect(
    page.getByText(
      "Bộ sách bài tập Hóa học lớp 8–12 chuẩn Chương trình GDPT 2018",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Đang xem: Free" }).click();
  await expect(
    page.getByText(
      "Bộ sách bài tập Hóa học lớp 8–12 chuẩn Chương trình GDPT 2018",
    ),
  ).not.toBeVisible();
  await page
    .getByRole("button", { name: "Đang xem: Premium (Ẩn QC)" })
    .click();

  // Kiểm tra chuyển Tab & mở/đóng Drawer
  await page.getByRole("tab", { name: /Bộ lọc rỗng/i }).click();
  await expect(
    page.getByText("Không tìm thấy học liệu phù hợp"),
  ).toBeVisible();
  await page.getByRole("tab", { name: /Danh sách bài học/i }).click();

  const drawerButton = page.getByRole("button", {
    name: "Mở hộp thoại / Drawer mẫu",
  });
  const drawerButtonBox = await drawerButton.boundingBox();
  expect(drawerButtonBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await drawerButton.click();
  await expect(
    page.getByRole("dialog", { name: "Hộp thoại chuẩn LearnChemix" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();

  // Kiểm tra lọc menu RBAC trên AdminShell (desktop kiểm tra trực tiếp sidebar; mobile kiểm tra drawer menu quản trị)
  await page.getByRole("button", { name: "Phân tích dữ liệu" }).click();
  const isMobile = testInfo.project.name === "mobile-360";
  if (isMobile) {
    await page.getByRole("button", { name: "Mở menu điều hướng" }).click();
    await expect(
      page.getByRole("dialog", { name: "Điều hướng LearnChemix" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Đóng hộp thoại" }).click();

    await page.getByRole("button", { name: "Mở menu quản trị" }).click();
    const adminDialog = page.getByRole("dialog", { name: "Menu quản trị" });
    await expect(adminDialog.getByText("Tổng quan phân tích")).toBeVisible();
    await expect(adminDialog.getByText("Vai trò & Bảo mật")).not.toBeVisible();
    await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  } else {
    await expect(page.getByRole("link", { name: "Tổng quan phân tích" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Vai trò & Bảo mật" }),
    ).not.toBeVisible();
  }

  // Không tràn ngang ở cả 1440px và 360px
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  await page.screenshot({
    path: testInfo.outputPath(`design-system-${testInfo.project.name}.png`),
    fullPage: true,
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  LockedState,
  SafeAdBanner,
  Tabs,
} from "@learnchemix/ui";
import { AdminSidebar, getAdminNavItemsForRole } from "@/components/layout";

describe("packages/ui & Layout Shells (lát cắt 0.2)", () => {
  it("đường thành công: Button hỗ trợ trạng thái đang tải và vô hiệu hóa bấm lặp", () => {
    const onClick = vi.fn();
    render(
      <Button isLoading loadingText="Đang lưu..." onClick={onClick}>
        Lưu
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "Đang lưu..." });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("đường thành công: Tabs chuyển tab và DataTable hiển thị trạng thái rỗng", () => {
    render(
      <Tabs
        items={[
          {
            id: "filled",
            label: "Có dữ liệu",
            content: (
              <DataTable
                columns={[
                  {
                    key: "name",
                    header: "Tên bài",
                    cell: (row: { id: string; name: string }) => row.name,
                  },
                ]}
                rows={[{ id: "1", name: "Điều chế khí oxygen" }]}
                rowKey={(row) => row.id}
              />
            ),
          },
          {
            id: "empty",
            label: "Trống",
            content: (
              <DataTable
                columns={[
                  {
                    key: "name",
                    header: "Tên bài",
                    cell: (row: { id: string; name: string }) => row.name,
                  },
                ]}
                rows={[]}
                rowKey={(row) => row.id}
                emptyState={
                  <EmptyState
                    title="Chưa có học liệu"
                    description="Hãy thử bộ lọc khác."
                  />
                }
              />
            ),
          },
        ]}
      />,
    );

    expect(screen.getByText("Điều chế khí oxygen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Trống" }));
    expect(screen.getByText("Chưa có học liệu")).toBeInTheDocument();
  });

  it("đường thành công: Drawer đóng được bằng nút đóng và phím Escape", () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose} title="Menu di động">
        <p>Nội dung drawer</p>
      </Drawer>,
    );

    expect(screen.getByRole("dialog", { name: "Menu di động" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Đóng hộp thoại" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("SafeAdBanner ẩn hoàn toàn với Premium và chặn liên kết không phải https", () => {
    const { rerender } = render(
      <SafeAdBanner
        slot="LESSON_LIBRARY_BOTTOM"
        sponsorName="Đối tác giáo dục"
        headline="Sách Hóa học GDPT 2018"
        href="javascript:alert(1)"
      />,
    );

    expect(screen.getByText("Sách Hóa học GDPT 2018")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    rerender(
      <SafeAdBanner
        slot="LESSON_LIBRARY_BOTTOM"
        sponsorName="Đối tác giáo dục"
        headline="Sách Hóa học GDPT 2018"
        href="https://example.com"
        isPremiumUser
      />,
    );
    expect(
      screen.queryByText("Sách Hóa học GDPT 2018"),
    ).not.toBeInTheDocument();
  });

  it("đường lỗi: FormField báo lỗi hợp lệ và ErrorState gọi lại onRetry", () => {
    const onRetry = vi.fn();
    render(
      <div>
        <FormField id="code" label="Mã mời" error="Mã mời đã hết hạn">
          <Input id="code" hasError />
        </FormField>
        <LoadingState title="Đang tải..." />
        <ErrorState
          title="Lỗi kết nối"
          description="Máy chủ không phản hồi."
          onRetry={onRetry}
        />
      </div>,
    );

    expect(screen.getByLabelText("Mã mời")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByText("Mã mời đã hết hạn")).toHaveAttribute(
      "role",
      "alert",
    );
    expect(screen.getByText("Đang tải...")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Thử tải lại" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("đường bị từ chối quyền & khóa: ForbiddenState, LockedState và lọc menu Admin theo RBAC (QD-04)", () => {
    render(
      <div>
        <ForbiddenState
          title="Không có quyền giáo viên"
          description="Tài khoản chưa được xác minh."
        />
        <LockedState
          reasonLabel="KHÓA AI KHI CHƠI"
          title="Trợ lý AI đang bị khóa"
          description="Hoàn thành phiên chơi trước khi hỏi AI."
        />
        <AdminSidebar role="ANALYST" activeId="analytics" />
      </div>,
    );

    expect(screen.getByText("Không có quyền giáo viên")).toBeInTheDocument();
    expect(screen.getByText("KHÓA AI KHI CHƠI")).toBeInTheDocument();

    // ANALYST chỉ được xem Phân tích và Doanh thu & QC, bị từ chối các mục quản trị nhạy cảm
    expect(screen.getByText("Tổng quan phân tích")).toBeInTheDocument();
    expect(screen.getByText("Doanh thu & Quảng cáo")).toBeInTheDocument();
    expect(screen.queryByText("Vai trò & Bảo mật")).not.toBeInTheDocument();
    expect(screen.queryByText("Quản lý người dùng")).not.toBeInTheDocument();
    expect(screen.queryByText("Quản lý học liệu")).not.toBeInTheDocument();

    expect(getAdminNavItemsForRole("SUPER_ADMIN")).toHaveLength(8);
    expect(
      getAdminNavItemsForRole("CONTENT_EDITOR").map((item) => item.id),
    ).toEqual(["content", "games", "question-bank"]);
    expect(
      getAdminNavItemsForRole("SUPPORT_AGENT").map((item) => item.id),
    ).toEqual(["content", "users", "reports"]);
    expect(getAdminNavItemsForRole("ANALYST").map((item) => item.id)).toEqual([
      "analytics",
      "revenue",
    ]);
  });
});

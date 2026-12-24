import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminRolesPanel } from "@/features/admin/admin-roles-panel";
import { AdminUsersPanel } from "@/features/admin/admin-users-panel";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";
import { RegisterForm } from "@/features/auth/register-form";

afterEach(() => {
  cleanup();
});

describe("Giao diện Xác thực & Phân quyền (Lát 1.1)", () => {
  it("form đăng ký hiển thị đủ nhánh Học sinh (<16t QD-08) và Giáo viên (PENDING QD-14)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "00000000-0000-4000-8000-000000000008",
              code: "GRADE_8",
              name: "Lớp 8",
              level: "THCS",
              sortOrder: 8,
            },
          ],
          meta: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<RegisterForm />);

    // Mặc định là tab Học sinh -> có trường Ngày sinh
    const dobInput = screen.getByLabelText(/Ngày sinh/i);
    fireEvent.change(dobInput, { target: { value: "2012-06-15" } });
    expect(
      screen.getByText(/Lưu ý dành cho học sinh dưới 16 tuổi/i),
    ).toBeInTheDocument();

    // Chuyển sang tab Giáo viên -> hiển thị trường Tên trường và Tỉnh/Thành phố
    fireEvent.click(screen.getByRole("tab", { name: /Giáo viên Hóa học/i }));
    expect(
      screen.getByLabelText(/Tên trường đang công tác/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Tỉnh \/ Thành phố/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Lớp 8" })).toBeInTheDocument();
    });

    fetchSpy.mockRestore();
  });

  it("form quên mật khẩu hiển thị thông báo trung tính sau khi gửi thành công", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            message:
              "Nếu địa chỉ email đã được đăng ký trên LearnChemix, hướng dẫn khôi phục mật khẩu đã được gửi tới hộp thư của bạn.",
          },
          meta: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText(/Địa chỉ email/i), {
      target: { value: "hocsinh@example.com" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Gửi liên kết đặt lại mật khẩu/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/Đã tiếp nhận yêu cầu/i)).toBeInTheDocument();
    });

    fetchSpy.mockRestore();
  });

  it("chặn truy cập /admin/users và /admin/roles khi chưa đăng nhập Quản trị 2FA", async () => {
    const { unmount } = render(<AdminUsersPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không đủ quyền truy cập Quản lý người dùng/i),
      ).toBeInTheDocument();
    });
    unmount();

    render(<AdminRolesPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không có quyền truy cập Vai trò & Bảo mật/i),
      ).toBeInTheDocument();
    });
  });
});

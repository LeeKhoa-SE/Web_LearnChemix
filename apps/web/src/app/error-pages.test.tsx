import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RootError from "./error";
import GlobalError from "./global-error";
import NotFound from "./not-found";

vi.mock("./globals.css", () => ({}));

describe("Trang lỗi 404 và Error Boundary 500", () => {
  afterEach(() => {
    cleanup();
  });
  it("NotFound hiển thị tiếng Việt, mã lỗi 404, điều hướng hợp lệ và 0 quảng cáo", () => {
    const { container } = render(<NotFound />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Không tìm thấy trang bạn yêu cầu/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Mã lỗi 404 · Không tìm thấy trang/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Về trang chủ/i }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByRole("link", { name: /Khám phá bài học/i }),
    ).toHaveAttribute("href", "/lessons");
    expect(container.querySelector("[data-ad-slot]")).toBeNull();
  });

  it("RootError không lộ chi tiết lỗi nội bộ, có role alert, thử lại gọi retry/reset và về trang chủ", () => {
    const secretError = Object.assign(
      new Error(
        "DATABASE_URL=postgres://secret_pass@db:5432 stack: internal_secret_token",
      ),
      { digest: "DIGEST_INTERNAL_999" },
    );
    const retry = vi.fn();

    const { container, rerender } = render(
      <RootError error={secretError} retry={retry} />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Đã xảy ra sự cố tạm thời/i,
      }),
    ).toBeInTheDocument();
    expect(container.textContent).not.toContain("DATABASE_URL");
    expect(container.textContent).not.toContain("secret_pass");
    expect(container.textContent).not.toContain("internal_secret_token");
    expect(container.textContent).not.toContain("DIGEST_INTERNAL_999");
    expect(
      screen.getByRole("link", { name: /Về trang chủ/i }),
    ).toHaveAttribute("href", "/");
    expect(container.querySelector("[data-ad-slot]")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Thử lại/i }));
    expect(retry).toHaveBeenCalledTimes(1);

    const reset = vi.fn();
    rerender(<RootError error={secretError} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: /Thử lại/i }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("GlobalError không lộ chi tiết lỗi nội bộ, thử lại gọi retry và có liên kết về trang chủ", () => {
    const secretError = Object.assign(
      new Error(
        "DATABASE_URL=postgres://secret_pass@db:5432 stack: internal_secret_token",
      ),
      { digest: "DIGEST_INTERNAL_999" },
    );
    const retry = vi.fn();
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        <GlobalError error={secretError} retry={retry} />,
        { container: document.documentElement },
      );

      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(
        screen.getByRole("heading", {
          level: 1,
          name: /Hệ thống đang gặp sự cố/i,
        }),
      ).toBeInTheDocument();
      expect(container.textContent).not.toContain("DATABASE_URL");
      expect(container.textContent).not.toContain("secret_pass");
      expect(container.textContent).not.toContain("internal_secret_token");
      expect(container.textContent).not.toContain("DIGEST_INTERNAL_999");
      expect(
        screen.getByRole("link", { name: /Về trang chủ/i }),
      ).toHaveAttribute("href", "/");
      expect(container.querySelector("[data-ad-slot]")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /Thử lại/i }));
      expect(retry).toHaveBeenCalledTimes(1);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

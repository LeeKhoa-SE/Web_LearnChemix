import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiTutorView } from "@/features/ai-tutor/ai-tutor-view";

afterEach(() => {
  cleanup();
});

describe("Giao diện Trợ lý Hóa học AI W08 (Lát 1.6)", () => {
  it("bảo vệ /ai-tutor sạch sẽ khi người dùng chưa đăng nhập", async () => {
    render(<AiTutorView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để trò chuyện với Trợ lý Hóa học AI/i),
      ).toBeInTheDocument();
    });
  });
});

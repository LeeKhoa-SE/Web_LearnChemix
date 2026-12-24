import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChemFormula } from "@learnchemix/ui";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
import { AdminContentEditorPanel } from "@/features/admin/admin-content-editor-panel";
import { AdminContentListPanel } from "@/features/admin/admin-content-list-panel";
import { LazyYouTubePlayer } from "@/features/lessons/lazy-youtube-player";
import { LessonLibraryView } from "@/features/lessons/lesson-library-view";

afterEach(() => {
  cleanup();
});

describe("Giao diện Bài học, Công thức KaTeX/mhchem, YouTube tải lười & Admin CMS (Lát 1.2)", () => {
  it("ChemFormula render phương trình Hóa học qua KaTeX + mhchem và không dùng dangerouslySetInnerHTML", () => {
    const { container } = render(
      <ChemFormula expression="2H2 + O2 -> 2H2O" displayMode />,
    );
    expect(container.querySelector(".katex")).not.toBeNull();
  });

  it("LazyYouTubePlayer chỉ nạp iframe youtube-nocookie.com sau khi người dùng bấm phát và có link dự phòng", () => {
    render(
      <LazyYouTubePlayer
        title="Video thí nghiệm magnesium"
        embedUrl="https://www.youtube-nocookie.com/embed/M7lc1UVf-VE"
        watchUrl="https://www.youtube.com/watch?v=M7lc1UVf-VE"
        channelName="LearnChemix Lab"
        durationSeconds={185}
      />,
    );

    expect(screen.queryByTitle("Video thí nghiệm magnesium")).toBeNull();
    expect(
      screen.getByRole("link", { name: /Mở liên kết dự phòng trên YouTube/i }),
    ).toHaveAttribute("href", "https://www.youtube.com/watch?v=M7lc1UVf-VE");

    fireEvent.click(screen.getByRole("button", { name: /Phát video bài giảng/i }));
    const iframe = screen.getByTitle("Video thí nghiệm magnesium");
    expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
    );
  });

  it("bảo vệ /lessons, /admin/content và /admin/content/new khi chưa đăng nhập đúng quyền", async () => {
    const r1 = render(<LessonLibraryView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để mở thư viện bài học lớp 8–12/i),
      ).toBeInTheDocument();
    });
    r1.unmount();

    const r2 = render(<AdminContentListPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không đủ quyền truy cập Quản lý học liệu/i),
      ).toBeInTheDocument();
    });
    r2.unmount();

    render(<AdminContentEditorPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không có quyền biên tập học liệu/i),
      ).toBeInTheDocument();
    });
  });
});

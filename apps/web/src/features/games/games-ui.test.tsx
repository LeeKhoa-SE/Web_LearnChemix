import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { AdminGameEditorPanel } from "@/features/admin/admin-game-editor-panel";
import { AdminGamesPanel } from "@/features/admin/admin-games-panel";
import { GameDragDropBoard } from "@/features/games/game-drag-drop-board";
import { GameHubView } from "@/features/games/game-hub-view";
import { GamePlayView } from "@/features/games/game-play-view";
import * as authClient from "@/lib/api-client/auth";
import * as gamesClient from "@/lib/api-client/games";
import * as monetizationClient from "@/lib/api-client/monetization";
import * as supabaseBrowser from "@/lib/auth/supabase-browser";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Giao diện Game mô phỏng, Kéo-thả chạm-chọn & Admin CMS Games (Lát 1.4)", () => {
  it("GameDragDropBoard hỗ trợ cơ chế chạm-chọn rồi chạm-vùng-thả và bỏ đặt hóa chất (QD-10)", () => {
    const onChange = vi.fn();
    render(
      <GameDragDropBoard
        options={[
          {
            id: "opt-zn",
            optionKey: "REAG_ZN",
            label: "Viên zinc",
            chemicalFormula: "Zn",
          },
          {
            id: "opt-hcl",
            optionKey: "REAG_HCL",
            label: "Dung dịch HCl loãng",
            chemicalFormula: "HCl",
          },
        ]}
        zones={[
          { id: "zone_solid", label: "Vị trí mẫu kim loại rắn" },
          { id: "zone_liquid", label: "Vị trí dung dịch acid" },
        ]}
        placements={{}}
        onChangePlacements={onChange}
      />,
    );

    // Chạm chọn thẻ "Viên zinc"
    fireEvent.click(screen.getByText("Viên zinc"));
    // Bấm nút "Đặt vào vùng này" đầu tiên (zone_solid)
    const placeButtons = screen.getAllByRole("button", {
      name: /Đặt vào vùng này/i,
    });
    expect(placeButtons).toHaveLength(2);
    fireEvent.click(placeButtons[0]!);

    expect(onChange).toHaveBeenCalledWith({ "opt-zn": "zone_solid" });
  });

  it("bảo vệ /games, /games/[id]/play, /admin/games và /admin/games/new khi chưa đăng nhập đúng quyền", async () => {
    const r1 = render(<GameHubView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để vào Sảnh trò chơi mô phỏng thí nghiệm/i),
      ).toBeInTheDocument();
    });
    r1.unmount();

    const r2 = render(
      <GamePlayView levelId="11111111-1111-4111-8111-111111111111" />,
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Vui lòng đăng nhập để chơi trò chơi mô phỏng/i),
      ).toBeInTheDocument();
    });
    r2.unmount();

    const r3 = render(<AdminGamesPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không đủ quyền truy cập Quản lý trò chơi/i),
      ).toBeInTheDocument();
    });
    r3.unmount();

    render(<AdminGameEditorPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không đủ quyền biên tập trò chơi/i),
      ).toBeInTheDocument();
    });
  });

  it("GameHubView dùng bộ lọc responsive co giãn được ở màn hình hẹp 360px", async () => {
    vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
    vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "token-game-1" } },
        }),
      },
    } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

    vi.spyOn(authClient, "fetchGrades").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [{ id: "g-8", code: "GRADE_8", name: "Lớp 8", level: "THCS", sortOrder: 8 }],
    });
    vi.spyOn(gamesClient, "fetchGameLevels").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [],
    });
    vi.spyOn(gamesClient, "fetchActiveGameSession").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: null,
    });
    vi.spyOn(monetizationClient, "fetchMyMonetization").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: { adFree: false } as unknown as Awaited<
        ReturnType<typeof monetizationClient.fetchMyMonetization>
      > extends { ok: true; data: infer D }
        ? D
        : never,
    });

    render(<GameHubView />);

    const difficultySelect = await screen.findByLabelText(/Lọc theo độ khó/i);
    const searchInput = screen.getByLabelText(/Tìm màn chơi/i);
    const filterForm = difficultySelect.closest("form");

    expect(filterForm?.className).toContain("flex-wrap");
    expect(difficultySelect.className).toContain("w-full");
    expect(difficultySelect.className).toContain("sm:w-[150px]");
    expect(searchInput.className).toContain("min-w-0");
    expect(searchInput.className).toContain("flex-1");
    expect(screen.getByRole("button", { name: /Tìm kiếm màn chơi/i })).toBeInTheDocument();
  });
});

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveVisualState } from "@learnchemix/shared-validation";
import { Experiment2DCanvas } from "@learnchemix/ui";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

let mockSessionToken: string | null = null;
const mockFetchExperimentDetail = vi.fn();
const mockRecordExperimentView = vi.fn();
const mockSubmitExperimentStepQuickCheck = vi.fn();

vi.mock("@/lib/auth/supabase-browser", () => ({
  isSupabaseConfigured: () => mockSessionToken !== null,
  getBrowserSupabaseClient: () => ({
    auth: {
      getSession: async () => ({
        data: {
          session: mockSessionToken ? { access_token: mockSessionToken } : null,
        },
      }),
    },
  }),
}));

vi.mock("@/lib/api-client/experiments", () => ({
  fetchExperimentDetail: (...args: unknown[]) => mockFetchExperimentDetail(...args),
  recordExperimentView: (...args: unknown[]) => mockRecordExperimentView(...args),
  submitExperimentStepQuickCheck: (...args: unknown[]) =>
    mockSubmitExperimentStepQuickCheck(...args),
}));

import { AdminExperimentEditorPanel } from "@/features/admin/admin-experiment-editor-panel";
import { ExperimentDetailView } from "@/features/experiments/experiment-detail-view";
import { ExperimentLibraryView } from "@/features/experiments/experiment-library-view";

beforeEach(() => {
  mockSessionToken = null;
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("Giao diện Thí nghiệm 2D + YouTube & Admin CMS (Lát 1.3)", () => {
  it("Experiment2DCanvas hiển thị SVG mô phỏng và mô tả văn bản cho visualStateKey hợp lệ", () => {
    const resolved = resolveVisualState("GAS_BUBBLES_H2");
    expect(resolved).not.toBeNull();

    const { container } = render(
      <Experiment2DCanvas
        visualStateKey="GAS_BUBBLES_H2"
        state={resolved}
        stepTitle="Bước 2: Nhỏ dung dịch HCl loãng"
        phenomenonNote="Sủi bọt khí không màu H2 mạnh trên bề mặt mảnh zinc."
      />,
    );

    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.getByText(/Sủi bọt khí H2/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Sủi bọt khí không màu H2 mạnh trên bề mặt mảnh zinc/i),
    ).toBeInTheDocument();
  });

  it("Experiment2DCanvas báo lỗi tường minh khi gặp visualStateKey lạ (không im lặng bỏ qua)", () => {
    const unknownState = resolveVisualState("UNKNOWN_CUSTOM_STATE_999");
    expect(unknownState).toBeNull();

    render(
      <Experiment2DCanvas
        visualStateKey="UNKNOWN_CUSTOM_STATE_999"
        state={unknownState}
      />,
    );

    expect(
      screen.getByText(/Lỗi cấu hình trạng thái thí nghiệm 2D/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/UNKNOWN_CUSTOM_STATE_999/i)).toBeInTheDocument();
  });

  it("bảo vệ /experiments, /experiments/[slug] và /admin/content/experiments/new khi chưa đăng nhập đúng quyền", async () => {
    const r1 = render(<ExperimentLibraryView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để mở phòng thí nghiệm Hóa học 2D/i),
      ).toBeInTheDocument();
    });
    r1.unmount();

    const r2 = render(
      <ExperimentDetailView slug="demo-zinc-tac-dung-hydrochloric-acid-lop-8" />,
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Vui lòng đăng nhập để thực hành thí nghiệm 2D/i),
      ).toBeInTheDocument();
    });
    r2.unmount();

    render(<AdminExperimentEditorPanel />);
    await waitFor(() => {
      expect(
        screen.getByText(/Không đủ quyền biên tập thí nghiệm/i),
      ).toBeInTheDocument();
    });
  });

  it("bấm liên tiếp 3 bước trong 0,1 giây ghi watchSecondsDelta = 0 (không phải 15s) và vẫn hoàn thành quan sát", async () => {
    vi.useFakeTimers();
    mockSessionToken = "exp-test-token";

    const baseExp = {
      id: "00000000-0000-4000-8000-000000000100",
      slug: "demo-3-steps-fast",
      title: "Thí nghiệm 3 bước Zn + HCl",
      description: "Kiểm thử đo thời gian hiển thị thực.",
      chemicalEquation: "Zn + 2HCl -> ZnCl2 + H2",
      mode: "SIMULATION_2D" as const,
      safetyWarning: "Đeo kính bảo hộ khi thực hành trong phòng thí nghiệm.",
      durationSeconds: 180,
      grade: { id: "g8", code: "GRADE_8" as const, name: "Lớp 8", level: "THCS" as const, sortOrder: 8 },
      topic: { id: "t1", slug: "acid", title: "Acid" },
      steps: [
        {
          id: "s1",
          stepOrder: 1,
          title: "Bước 1: Chuẩn bị bình",
          instruction: "Đặt bình phản ứng sạch.",
          phenomenonNote: "Bình trống.",
          visualStateKey: "IDLE_BEAKER",
          quickQuestion: null,
        },
        {
          id: "s2",
          stepOrder: 2,
          title: "Bước 2: Rót HCl",
          instruction: "Rót dung dịch HCl loãng.",
          phenomenonNote: "Dung dịch trong suốt.",
          visualStateKey: "CLEAR_SOLUTION",
          quickQuestion: null,
        },
        {
          id: "s3",
          stepOrder: 3,
          title: "Bước 3: Thả viên Zn",
          instruction: "Thả viên zinc vào dung dịch.",
          phenomenonNote: "Sủi bọt khí H2.",
          visualStateKey: "GAS_BUBBLES_H2",
          quickQuestion: null,
        },
      ],
      media: [],
      view: {
        lastStepOrder: 0,
        isCompleted: false,
        watchSeconds: 0,
        lastViewedAt: null,
      },
    };

    let serverMaxStep = 0;
    let serverWatchSeconds = 0;
    mockFetchExperimentDetail.mockResolvedValue({ ok: true, data: baseExp });
    mockRecordExperimentView.mockImplementation(
      async (_token: string, _slug: string, body: { lastStepOrder: number; watchSecondsDelta: number }) => {
        serverMaxStep = Math.max(serverMaxStep, body.lastStepOrder);
        serverWatchSeconds += body.watchSecondsDelta;
        return {
          ok: true,
          data: {
            lastStepOrder: serverMaxStep,
            watchSeconds: serverWatchSeconds,
            isCompleted: serverMaxStep >= 3,
            lastViewedAt: new Date().toISOString(),
          },
        };
      },
    );

    render(<ExperimentDetailView slug={baseExp.slug} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      vi.advanceTimersByTime(50);
      fireEvent.click(screen.getByRole("button", { name: /Bước tiếp/i }));
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(50);
      fireEvent.click(screen.getByRole("button", { name: /Bước tiếp/i }));
      await Promise.resolve();
    });

    const recordedBodies = mockRecordExperimentView.mock.calls.map(
      (call) => call[2] as { lastStepOrder: number; watchSecondsDelta: number },
    );
    const totalDelta = recordedBodies.reduce((sum, b) => sum + b.watchSecondsDelta, 0);
    expect(recordedBodies.length).toBeGreaterThanOrEqual(3);
    expect(totalDelta).toBe(0);
    expect(serverMaxStep).toBe(3);
    expect(screen.getByText(/Đã hoàn thành quan sát/i)).toBeInTheDocument();
  });

  it("không cộng thời gian khi tab bị ẩn (visibilityState = hidden), chỉ cộng thời gian hiển thị thực", async () => {
    vi.useFakeTimers();
    mockSessionToken = "exp-test-token-vis";

    const originalVisibility = Object.getOwnPropertyDescriptor(
      document,
      "visibilityState",
    );
    let currentVisibility: DocumentVisibilityState = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => currentVisibility,
    });

    try {
      const baseExp = {
        id: "00000000-0000-4000-8000-000000000101",
        slug: "demo-visibility-time",
        title: "Thí nghiệm kiểm thử ẩn tab",
        description: "Chỉ tính thời gian hiển thị thực khi tab đang mở.",
        chemicalEquation: "Zn + 2HCl -> ZnCl2 + H2",
        mode: "SIMULATION_2D" as const,
        safetyWarning: "Đeo kính bảo hộ khi thực hành trong phòng thí nghiệm.",
        durationSeconds: 180,
        grade: { id: "g8", code: "GRADE_8" as const, name: "Lớp 8", level: "THCS" as const, sortOrder: 8 },
        topic: { id: "t1", slug: "acid", title: "Acid" },
        steps: [
          {
            id: "s1",
            stepOrder: 1,
            title: "Bước 1",
            instruction: "Quan sát bước 1.",
            phenomenonNote: "Bình trống.",
            visualStateKey: "IDLE_BEAKER",
            quickQuestion: null,
          },
          {
            id: "s2",
            stepOrder: 2,
            title: "Bước 2",
            instruction: "Quan sát bước 2.",
            phenomenonNote: "Dung dịch trong suốt.",
            visualStateKey: "CLEAR_SOLUTION",
            quickQuestion: null,
          },
        ],
        media: [],
        view: {
          lastStepOrder: 0,
          isCompleted: false,
          watchSeconds: 0,
          lastViewedAt: null,
        },
      };

      let totalWatch = 0;
      mockFetchExperimentDetail.mockResolvedValue({ ok: true, data: baseExp });
      mockRecordExperimentView.mockImplementation(
        async (_token: string, _slug: string, body: { lastStepOrder: number; watchSecondsDelta: number }) => {
          totalWatch += body.watchSecondsDelta;
          return {
            ok: true,
            data: {
              lastStepOrder: body.lastStepOrder,
              watchSeconds: totalWatch,
              isCompleted: body.lastStepOrder >= 2,
              lastViewedAt: new Date().toISOString(),
            },
          };
        },
      );

      render(<ExperimentDetailView slug={baseExp.slug} />);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Hiển thị thực 4 giây
      await act(async () => {
        vi.advanceTimersByTime(4000);
        currentVisibility = "hidden";
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });

      // Tab ẩn trong 20 giây -> không được cộng
      await act(async () => {
        vi.advanceTimersByTime(20_000);
        currentVisibility = "visible";
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
      });

      // Hiển thị thêm 2 giây rồi sang bước 2 -> tổng đúng 6 giây
      await act(async () => {
        vi.advanceTimersByTime(2000);
        fireEvent.click(screen.getByRole("button", { name: /Bước tiếp/i }));
        await Promise.resolve();
      });

      expect(totalWatch).toBe(6);
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, "visibilityState", originalVisibility);
      }
    }
  });
});

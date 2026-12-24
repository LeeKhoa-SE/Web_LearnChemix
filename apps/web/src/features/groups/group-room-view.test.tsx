import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SOCKET_EVENTS,
  type GroupGameRoomStateDto,
  type GroupRoomStepResolutionDto,
} from "@learnchemix/api-contracts";

const mockSocketListeners = new Map<string, Array<(...args: unknown[]) => void>>();
const mockSocket = {
  connected: true,
  on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
    const list = mockSocketListeners.get(event) ?? [];
    list.push(cb);
    mockSocketListeners.set(event, list);
  }),
  emit: vi.fn(),
  disconnect: vi.fn(),
};

function emitMockSocketEvent(event: string, payload: unknown): void {
  const list = mockSocketListeners.get(event) ?? [];
  for (const cb of list) {
    cb(payload);
  }
}

vi.mock("socket.io-client", () => ({
  io: () => mockSocket,
}));

vi.mock("@/lib/auth/supabase-browser", () => ({
  isSupabaseConfigured: () => true,
  getBrowserSupabaseClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "test-token" } },
      }),
    },
  }),
}));

const mockFetchCurrentUser = vi.fn();
const mockJoinGroupRoom = vi.fn();
const mockFetchGroupRoomState = vi.fn();
const mockResolveGroupRoomStep = vi.fn();
const mockCastGroupRoomVote = vi.fn();
const mockStartGroupRoom = vi.fn();
const mockLeaveGroupRoom = vi.fn();

vi.mock("@/lib/api-client/auth", () => ({
  fetchCurrentUser: (...args: unknown[]) => mockFetchCurrentUser(...args),
}));

vi.mock("@/lib/api-client/groups-realtime", () => ({
  joinGroupRoom: (...args: unknown[]) => mockJoinGroupRoom(...args),
  fetchGroupRoomState: (...args: unknown[]) => mockFetchGroupRoomState(...args),
  resolveGroupRoomStep: (...args: unknown[]) =>
    mockResolveGroupRoomStep(...args),
  castGroupRoomVote: (...args: unknown[]) => mockCastGroupRoomVote(...args),
  startGroupRoom: (...args: unknown[]) => mockStartGroupRoom(...args),
  leaveGroupRoom: (...args: unknown[]) => mockLeaveGroupRoom(...args),
}));

import { GroupRoomView } from "@/features/groups/group-room-view";

const GROUP_ID = "00000000-0000-4000-8000-000000000001";
const ROOM_ID = "00000000-0000-4000-8000-000000000002";
const HOST_ID = "00000000-0000-4000-8000-000000000010";
const MEMBER_ID = "00000000-0000-4000-8000-000000000011";

function buildRoomState(
  overrides: Partial<GroupGameRoomStateDto> = {},
): GroupGameRoomStateDto {
  const stepOrder = overrides.currentStepOrder ?? 1;
  return {
    id: ROOM_ID,
    groupId: GROUP_ID,
    gameLevelId: "00000000-0000-4000-8000-000000000020",
    gameLevelTitle: "Phòng thí nghiệm Zn + HCl",
    roomCode: "RM-TEST01",
    hostUserId: HOST_ID,
    hostDisplayName: "Chủ phòng A",
    status: "PLAYING",
    currentStepOrder: stepOrder,
    totalSteps: 2,
    stateVersion: 3,
    teamXp: 0,
    participantCount: 2,
    createdAt: "2026-12-24T08:00:00.000Z",
    startedAt: "2026-12-24T08:00:00.000Z",
    endedAt: null,
    stepStartedAt: "2026-12-24T07:58:00.000Z",
    stepDeadlineAt: new Date(Date.now() - 1000).toISOString(),
    participants: [
      {
        userId: HOST_ID,
        displayName: "Chủ phòng A",
        avatarUrl: null,
        isHost: true,
        isOnline: true,
        hasVotedCurrentStep: false,
      },
      {
        userId: MEMBER_ID,
        displayName: "Thành viên B",
        avatarUrl: null,
        isHost: false,
        isOnline: true,
        hasVotedCurrentStep: true,
      },
    ],
    currentStep: {
      id: `step-${stepOrder}`,
      stepOrder,
      stepType: "MULTIPLE_CHOICE",
      title: `Câu hỏi bước ${stepOrder}`,
      instruction: "Chọn đáp án đúng nhất.",
      hasHint: false,
      stepXp: 25,
      sceneConfig: {
        visualStateBefore: "IDLE_BEAKER",
      },
      question: {
        id: `q-${stepOrder}`,
        promptText: `Hiện tượng bước ${stepOrder} là gì?`,
        pointsXp: 25,
        options: [
          {
            id: `opt-${stepOrder}-a`,
            optionKey: "A",
            label: "Sủi bọt khí H2",
            chemicalFormula: null,
          },
          {
            id: `opt-${stepOrder}-b`,
            optionKey: "B",
            label: "Không có hiện tượng",
            chemicalFormula: null,
          },
        ],
      },
    },
    mySelectedOptionId: `opt-${stepOrder}-a`,
    voteTally: [{ optionId: `opt-${stepOrder}-a`, voteCount: 1 }],
    lastResolution: null,
    mySessionId: "sess-1",
    ...overrides,
  };
}

beforeEach(() => {
  mockSocketListeners.clear();
  vi.clearAllMocks();
  mockFetchCurrentUser.mockResolvedValue({
    ok: true,
    data: { id: HOST_ID, displayName: "Chủ phòng A" },
  });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("GroupRoomView (W13) — Tự chốt QD-17 và xử lý đua chốt thủ công", () => {
  it("khi hết 60s có 1/2 phiếu, đồng bộ/socket chuyển bước tiếp theo không đứng ở 0s", async () => {
    const step1 = buildRoomState({ currentStepOrder: 1, stateVersion: 3 });
    const resolution1: GroupRoomStepResolutionDto = {
      stepOrder: 1,
      gameStepId: "step-1",
      chosenOptionId: "opt-1-a",
      isCorrect: true,
      decidedBy: "MAJORITY",
      stepXpEarned: 25,
      explanationAfterAnswer: "Zn tác dụng HCl sinh khí H2.",
      visualStateAfter: "GAS_BUBBLES_H2",
      teamXpTotal: 25,
    };
    const step2 = buildRoomState({
      currentStepOrder: 2,
      stateVersion: 4,
      teamXp: 25,
      voteTally: [],
      mySelectedOptionId: null,
      stepDeadlineAt: new Date(Date.now() + 60_000).toISOString(),
      lastResolution: resolution1,
    });

    mockJoinGroupRoom.mockResolvedValue({ ok: true, data: step1 });
    mockFetchGroupRoomState.mockResolvedValue({ ok: true, data: step2 });

    render(<GroupRoomView groupId={GROUP_ID} roomId={ROOM_ID} />);
    await waitFor(() => {
      expect(screen.getByText(/Bước 1: Câu hỏi bước 1/i)).toBeInTheDocument();
    });

    // Giả lập server tự chốt và phát sự kiện realtime
    act(() => {
      emitMockSocketEvent(SOCKET_EVENTS.ROOM_STEP_RESOLVED, resolution1);
      emitMockSocketEvent(SOCKET_EVENTS.ROOM_STATE, {
        ...step2,
        mySelectedOptionId: null,
        mySessionId: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Bước 2: Câu hỏi bước 2/i)).toBeInTheDocument();
      expect(screen.getByText(/Kết quả bước 1: Chính xác/i)).toBeInTheDocument();
    });
  });

  it("khi hết 60s nhưng chưa có phiếu nào (0 phiếu), giữ nguyên bước chờ QD-17 và không tự gọi API chốt", async () => {
    vi.useFakeTimers();
    const stepNoVotes = buildRoomState({
      currentStepOrder: 1,
      voteTally: [],
      mySelectedOptionId: null,
      stepDeadlineAt: new Date(Date.now() - 2000).toISOString(),
    });
    mockJoinGroupRoom.mockResolvedValue({ ok: true, data: stepNoVotes });

    render(<GroupRoomView groupId={GROUP_ID} roomId={ROOM_ID} />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.getByText(/Hết 60 giây nhưng chưa có phiếu nào/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Chốt đáp án bước này/i }),
    ).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    expect(mockFetchGroupRoomState).not.toHaveBeenCalled();
    expect(mockResolveGroupRoomStep).not.toHaveBeenCalled();
  });

  it("khi bấm chốt thủ công gặp đua 409 CONFLICT, không hiện lỗi giả và tự đồng bộ state mới nhất", async () => {
    const step1 = buildRoomState({
      currentStepOrder: 1,
      stateVersion: 3,
      stepDeadlineAt: new Date(Date.now() + 30_000).toISOString(),
    });
    const resolution1: GroupRoomStepResolutionDto = {
      stepOrder: 1,
      gameStepId: "step-1",
      chosenOptionId: "opt-1-a",
      isCorrect: true,
      decidedBy: "MAJORITY",
      stepXpEarned: 25,
      explanationAfterAnswer: "Đã chốt tự động trên server.",
      visualStateAfter: "GAS_BUBBLES_H2",
      teamXpTotal: 25,
    };
    const step2 = buildRoomState({
      currentStepOrder: 2,
      stateVersion: 4,
      teamXp: 25,
      voteTally: [],
      mySelectedOptionId: null,
      stepDeadlineAt: new Date(Date.now() + 60_000).toISOString(),
      lastResolution: resolution1,
    });

    mockJoinGroupRoom.mockResolvedValue({ ok: true, data: step1 });
    mockResolveGroupRoomStep.mockResolvedValue({
      ok: false,
      status: 409,
      code: "CONFLICT",
      message: "Bước hiện tại đã được chốt trước đó.",
    });
    mockFetchGroupRoomState.mockResolvedValue({ ok: true, data: step2 });

    render(<GroupRoomView groupId={GROUP_ID} roomId={ROOM_ID} />);
    await waitFor(() => {
      expect(screen.getByText(/Bước 1: Câu hỏi bước 1/i)).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Chốt đáp án bước này/i }),
    );

    await waitFor(() => {
      expect(mockResolveGroupRoomStep).toHaveBeenCalledWith(
        "test-token",
        ROOM_ID,
        1,
      );
      expect(mockFetchGroupRoomState).toHaveBeenCalledWith(
        "test-token",
        ROOM_ID,
      );
      expect(screen.getByText(/Bước 2: Câu hỏi bước 2/i)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/Bước hiện tại đã được chốt trước đó/i),
    ).not.toBeInTheDocument();
  });
});

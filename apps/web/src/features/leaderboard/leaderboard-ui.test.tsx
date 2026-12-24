import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StudyGroupSummaryDto } from "@learnchemix/api-contracts";
import { StudentDashboardView } from "@/features/dashboard/student-dashboard-view";
import { LeaderboardView } from "@/features/leaderboard/leaderboard-view";
import * as authClient from "@/lib/api-client/auth";
import * as groupsRealtimeClient from "@/lib/api-client/groups-realtime";
import * as groupsTeachersClient from "@/lib/api-client/groups-teachers";
import * as leaderboardClient from "@/lib/api-client/leaderboard";
import * as supabaseBrowser from "@/lib/auth/supabase-browser";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockAuthenticatedLeaderboard(options: {
  me: {
    rank: number | null;
    xp: number;
    isListed: boolean;
    reasonIfUnlisted: string | null;
  };
  withGroup?: boolean;
}) {
  vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
  vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "token-lb-1" } },
      }),
    },
  } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

  vi.spyOn(authClient, "fetchGrades").mockResolvedValue({
    ok: true,
    status: 200,
    meta: {},
    data: [],
  });
  vi.spyOn(leaderboardClient, "fetchGlobalLeaderboard").mockResolvedValue({
    ok: true,
    status: 200,
    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    data: {
      period: "weekly",
      periodKey: "2026-W52",
      entries: [
        {
          rank: 1,
          userId: "u-top",
          displayName: "Top Hóa 8",
          avatarUrl: null,
          gradeName: "Lớp 8",
          currentStreakDays: 7,
          xp: 320,
        },
      ],
      me: options.me,
    },
  });
  vi.spyOn(groupsTeachersClient, "fetchMyGroups").mockResolvedValue({
    ok: true,
    status: 200,
    meta: {},
    data: options.withGroup
      ? [
          {
            id: "grp-1",
            name: "Nhóm Hóa 8A",
            codeBadge: "H8A",
            gradeId: "g-8",
            gradeName: "Lớp 8",
            ownerId: "u-owner",
            ownerDisplayName: "Chủ nhóm",
            maxMembers: 30,
            activeMembersCount: 5,
            pendingMembersCount: 0,
            openAssignmentsCount: 0,
            isChatLocked: false,
            requireMemberApproval: false,
            myRole: "MEMBER",
            myStatus: "ACTIVE",
            inviteCode: null,
            createdAt: "2026-12-01T00:00:00.000Z",
          } as unknown as StudyGroupSummaryDto,
        ]
      : [],
  });
  vi.spyOn(groupsRealtimeClient, "fetchLeaderboardSnapshots").mockResolvedValue({
    ok: true,
    status: 200,
    meta: {},
    data: [],
  });
  vi.spyOn(groupsRealtimeClient, "fetchGroupLeaderboard").mockResolvedValue({
    ok: true,
    status: 200,
    meta: {},
    data: {
      groupId: "grp-1",
      groupName: "Nhóm Hóa 8A",
      entries: [],
      self: {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted:
          "Hãy tham gia phòng chơi nhóm để ghi điểm XP đầu tiên trong nhóm này!",
      },
    },
  });
}

describe("Giao diện Tổng quan W01 & Bảng xếp hạng W21 (Lát 1.5)", () => {
  it("bảo vệ /dashboard và /leaderboard sạch sẽ khi người dùng chưa đăng nhập", async () => {
    const r1 = render(<StudentDashboardView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để xem Tổng quan học tập & Chuỗi ngày học/i),
      ).toBeInTheDocument();
    });
    r1.unmount();

    render(<LeaderboardView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để xem Bảng xếp hạng Hóa học toàn server/i),
      ).toBeInTheDocument();
    });
  });

  it("hiển thị rõ trạng thái người mới 0 XP chưa có hạng và không lặp lý do", async () => {
    const reason =
      "Hãy hoàn thành bài học hoặc màn chơi đầu tiên để ghi danh lên bảng xếp hạng!";
    mockAuthenticatedLeaderboard({
      me: { rank: null, xp: 0, isListed: false, reasonIfUnlisted: reason },
      withGroup: true,
    });

    render(<LeaderboardView />);

    await waitFor(() => {
      expect(screen.getByText("Chưa có hạng")).toBeInTheDocument();
    });
    expect(screen.getByText(/Bạn hiện có 0 XP và chưa có hạng/i)).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(reason, "i"))).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Học bài đầu tiên/i })).toHaveAttribute(
      "href",
      "/lessons",
    );
    expect(screen.getByRole("link", { name: /Chơi màn mô phỏng/i })).toHaveAttribute(
      "href",
      "/games",
    );
    expect(
      await screen.findByText(/Hạng của bạn trong nhóm: Chưa có hạng/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("0 XP").length).toBeGreaterThanOrEqual(2);
  });

  it("hiển thị trạng thái đang ẩn trên BXH kèm link Cài đặt tài khoản", async () => {
    mockAuthenticatedLeaderboard({
      me: {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted:
          "Bạn đang tắt tùy chọn hiển thị trên bảng xếp hạng toàn server trong Cài đặt tài khoản.",
      },
    });

    render(<LeaderboardView />);

    await waitFor(() => {
      expect(screen.getByText("Đang ẩn trên BXH")).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Mở cài đặt BXH/i })).toHaveAttribute(
      "href",
      "/account",
    );
  });

  it("hiển thị rõ hướng dẫn hoàn thiện hồ sơ khi thiếu điều khoản, không in 0 XP giả hay nút học lại", async () => {
    const reason =
      "Bạn cần hoàn thiện hồ sơ và đồng ý điều khoản sử dụng để hiển thị trên bảng xếp hạng.";
    mockAuthenticatedLeaderboard({
      me: {
        rank: null,
        xp: 0,
        isListed: false,
        reasonIfUnlisted: reason,
      },
    });

    render(<LeaderboardView />);

    await waitFor(() => {
      expect(screen.getByText("Cần hoàn thiện hồ sơ")).toBeInTheDocument();
    });
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Hoàn thiện hồ sơ/i }),
    ).toHaveAttribute("href", "/account");
    expect(screen.queryByText(/Bạn hiện có 0 XP/i)).not.toBeInTheDocument();
    expect(screen.queryByText("0 XP")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Học bài đầu tiên/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Chơi màn mô phỏng/i }),
    ).not.toBeInTheDocument();
  });

  it("hiển thị đúng hạng và điểm XP cho người đã có hạng", async () => {
    mockAuthenticatedLeaderboard({
      me: {
        rank: 2,
        xp: 150,
        isListed: true,
        reasonIfUnlisted: null,
      },
    });

    render(<LeaderboardView />);

    await waitFor(() => {
      expect(screen.getByLabelText("Hạng 2")).toHaveTextContent("#2");
    });
    expect(screen.getByText("150 XP")).toBeInTheDocument();
    expect(screen.queryByText("Chưa có hạng")).not.toBeInTheDocument();
  });
});

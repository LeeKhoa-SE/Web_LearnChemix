import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { DynamicSafeAdBanner } from "@/components/dynamic-safe-ad-banner";
import { AdminAnalyticsView } from "@/features/admin/admin-analytics-view";
import { AdminReportsView } from "@/features/admin/admin-reports-view";
import { AdminRevenueView } from "@/features/admin/admin-revenue-view";
import { AdminUserDetailView } from "@/features/admin/admin-user-detail-view";
import { GroupDetailView } from "@/features/groups/group-detail-view";
import { GroupRoomView } from "@/features/groups/group-room-view";

afterEach(() => {
  cleanup();
});

const SAMPLE_GROUP_ID = "00000000-0000-4000-8000-000000000001";
const SAMPLE_ROOM_ID = "00000000-0000-4000-8000-000000000002";
const SAMPLE_USER_ID = "00000000-0000-4000-8000-000000000003";

describe("Giao diện Giai đoạn 3 — Nhóm Realtime, Hỗ trợ/Kiểm duyệt, Doanh thu & Phân tích (Lát 3.1–3.3)", () => {
  it("bảo vệ W29 /groups/[id] và W13 /groups/[id]/rooms/[roomId] khi chưa đăng nhập và tuyệt đối 0 quảng cáo", async () => {
    const r1 = render(<GroupDetailView groupId={SAMPLE_GROUP_ID} />);
    await waitFor(() => {
      expect(screen.getByText(/Đăng nhập để vào nhóm học tập/i)).toBeInTheDocument();
    });
    expect(r1.container.querySelector("[data-ad-slot]")).toBeNull();
    r1.unmount();

    const r2 = render(
      <GroupRoomView groupId={SAMPLE_GROUP_ID} roomId={SAMPLE_ROOM_ID} />,
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập để tham gia phòng chơi nhóm/i),
      ).toBeInTheDocument();
    });
    expect(r2.container.querySelector("[data-ad-slot]")).toBeNull();
  });

  it("bảo vệ W16 /admin/reports, W26 /admin/users/[id], W17 /admin/revenue và W09 /admin/analytics khi chưa có quyền Admin + 2FA", async () => {
    const r1 = render(<AdminReportsView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập tài khoản Quản trị \(2FA\) để truy cập/i),
      ).toBeInTheDocument();
    });
    expect(r1.container.querySelector("[data-ad-slot]")).toBeNull();
    r1.unmount();

    const r2 = render(<AdminUserDetailView userId={SAMPLE_USER_ID} />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập quản trị để xem hồ sơ/i),
      ).toBeInTheDocument();
    });
    expect(r2.container.querySelector("[data-ad-slot]")).toBeNull();
    r2.unmount();

    const r3 = render(<AdminRevenueView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập quản trị \(2FA\) để xem Doanh thu/i),
      ).toBeInTheDocument();
    });
    expect(r3.container.querySelector("[data-ad-slot]")).toBeNull();
    r3.unmount();

    const r4 = render(<AdminAnalyticsView />);
    await waitFor(() => {
      expect(
        screen.getByText(/Đăng nhập quản trị \(2FA\) để xem Tổng quan phân tích/i),
      ).toBeInTheDocument();
    });
    expect(r4.container.querySelector("[data-ad-slot]")).toBeNull();
  });

  it("DynamicSafeAdBanner ẩn hoàn toàn với người dùng Premium hoặc khi chưa xác thực (QD-23)", () => {
    const r1 = render(
      <DynamicSafeAdBanner slot="LESSON_LIBRARY_BOTTOM" isPremiumUser={true} />,
    );
    expect(r1.container.querySelector("[data-ad-slot]")).toBeNull();
    r1.unmount();

    const r2 = render(
      <DynamicSafeAdBanner slot="GAME_HUB_BOTTOM" isPremiumUser={false} />,
    );
    expect(r2.container.querySelector("[data-ad-slot]")).toBeNull();
  });
});

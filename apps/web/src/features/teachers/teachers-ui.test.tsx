import * as React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppPortalNavbar } from "@/components/layout/app-portal-navbar";
import * as authClient from "@/lib/api-client/auth";
import * as groupsTeachersClient from "@/lib/api-client/groups-teachers";
import * as supabaseBrowser from "@/lib/auth/supabase-browser";
import * as useBrowserSessionModule from "@/lib/auth/use-browser-session";
import { GroupsListView } from "../groups/groups-list-view";
import { GroupsJoinCreateView } from "../groups/groups-join-create-view";
import { TeacherOverviewView } from "./teacher-overview-view";
import { TeacherAssignView } from "./teacher-assign-view";
import { TeacherClassDetailView } from "./teacher-class-detail-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth/supabase-browser", () => ({
  isSupabaseConfigured: () => false,
  getBrowserSupabaseClient: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Groups & Verified Teacher Space UI (Lát 2.2)", () => {
  it("W07 & W22 chặn khách sạch và không có quảng cáo", async () => {
    const { container } = render(<GroupsListView />);
    expect(
      await screen.findByText(/Đăng nhập để tham gia Nhóm học/i),
    ).toBeTruthy();
    expect(container.querySelector("[data-ad-slot]")).toBeNull();

    render(<GroupsJoinCreateView />);
    expect(
      await screen.findByText(/Đăng nhập để tạo hoặc tham gia nhóm học/i),
    ).toBeTruthy();
  });

  it("W34, W37, W38 bảo vệ chặt không gian Giáo viên khi chưa đăng nhập", async () => {
    render(<TeacherOverviewView />);
    expect(
      await screen.findByText(/Chỉ dành cho Giáo viên đã xác minh/i),
    ).toBeTruthy();

    render(<TeacherAssignView />);
    expect(await screen.findByText(/Không có quyền giao bài/i)).toBeTruthy();

    render(
      <TeacherClassDetailView groupId="00000000-0000-4000-8000-000000000001" />,
    );
    expect(
      await screen.findByText(/Không có quyền truy cập lớp học này/i),
    ).toBeTruthy();
  });

  it("AppPortalNavbar chế độ giáo viên chống tràn ngang ở desktop 1440px", () => {
    vi.spyOn(useBrowserSessionModule, "useBrowserSession").mockReturnValue({
      ready: true,
      accessToken: "token-teacher",
    });
    vi.spyOn(useBrowserSessionModule, "getCachedPortalSummary").mockReturnValue({
      displayName: "Cô Giáo Hóa Học Rất Dài",
      gradeName: null,
      totalXp: 1200,
      streakDays: 5,
      aiLocked: false,
      isAdmin: true,
      adminHomeHref: "/admin/analytics",
      isTeacher: true,
    });
    vi.spyOn(authClient, "fetchCurrentUser").mockReturnValue(
      new Promise(() => {}),
    );

    const { container } = render(<AppPortalNavbar activeHref="/teacher" />);
    const header = container.querySelector("header");
    const nav = container.querySelector("nav");
    const inner = header?.firstElementChild;

    expect(header?.className).toContain("overflow-x-clip");
    expect(inner?.className).toContain("max-w-[1280px]");
    expect(nav?.className).toContain("xl:flex");
    expect(screen.getByText("GV")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Giáo viên/i })).toBeTruthy();
  });

  it("TeacherOverviewView cho phép badge xác minh xuống dòng khi tên trường dài", async () => {
    vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
    vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "token-teacher" } },
        }),
      },
    } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

    vi.spyOn(authClient, "fetchCurrentUser").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: {
        id: "t-1",
        displayName: "Cô Nguyễn Thị Minh",
        email: "teacher@example.edu.vn",
        avatarUrl: null,
        grade: null,
        roles: ["TEACHER"],
        status: "ACTIVE",
        mfaVerified: false,
        isUnder16: false,
        parentalConsentStatus: null,
        teacherProfile: {
          schoolName:
            "Trường Trung học phổ thông Chuyên Hóa học Khoa học Tự nhiên Khu vực Phía Nam",
          province: "TP. Hồ Chí Minh",
          verificationStatus: "VERIFIED",
        },
        createdAt: "2026-12-01T00:00:00.000Z",
      } as unknown as Awaited<
        ReturnType<typeof authClient.fetchCurrentUser>
      > extends { ok: true; data: infer D }
        ? D
        : never,
    });
    vi.spyOn(authClient, "fetchTeacherOverview").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: {
        teacherUserId: "t-1",
        verificationStatus: "VERIFIED",
        verifiedAt: "2026-12-02T00:00:00.000Z",
        schoolName:
          "Trường Trung học phổ thông Chuyên Hóa học Khoa học Tự nhiên Khu vực Phía Nam",
        province: "TP. Hồ Chí Minh",
        teachingGradeIds: [],
        classCount: 2,
        activeAssignmentsCount: 3,
      },
    });
    vi.spyOn(groupsTeachersClient, "fetchTeacherClasses").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [],
    });
    vi.spyOn(authClient, "fetchGrades").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [],
    });

    render(<TeacherOverviewView />);

    const badge = await screen.findByText(/VAI TRÒ GIÁO VIÊN · ĐÃ XÁC MINH/i);
    expect(badge.className).toContain("whitespace-normal");
    expect(badge.className).toContain("max-w-full");
  });
});

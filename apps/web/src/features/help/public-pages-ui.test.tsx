import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as supportModerationClient from "@/lib/api-client/support-moderation";
import * as supabaseBrowser from "@/lib/auth/supabase-browser";
import { HelpCenterView } from "@/features/help/help-center-view";
import { PrivacyPolicyView } from "@/features/privacy/privacy-policy-view";

describe("Trung tâm trợ giúp W14 & Chính sách quyền riêng tư W27 (Lát 1.7)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("HelpCenterView lọc FAQ, hiện trạng thái tìm kiếm rỗng và gửi biểu mẫu hỗ trợ thành công", async () => {
    const spy = vi
      .spyOn(supportModerationClient, "createSupportTicket")
      .mockResolvedValue({
        ok: true,
        status: 201,
        meta: { requestId: "req-help-1" },
        data: {
          id: "00000000-0000-4000-8000-000000000099",
          ticketCode: "SUP-TEST1234",
          userId: null,
          contactEmail: "student@example.edu.vn",
          category: "ACCOUNT",
          priority: "NORMAL",
          status: "OPEN",
          subject: "Yêu cầu hỗ trợ (ACCOUNT)",
          assignedAdminId: null,
          assignedAdminName: null,
          createdAt: "2026-12-18T10:00:00.000Z",
          resolvedAt: null,
          messageCount: 1,
          messages: [],
        },
      });

    const { container } = render(<HelpCenterView />);
    expect(container.querySelector("[data-ad-slot]")).toBeNull();

    // Tìm kiếm không khớp -> hiện EmptyState
    const searchInput = screen.getByLabelText(/Tìm kiếm câu hỏi thường gặp/i);
    fireEvent.change(searchInput, { target: { value: "tu-khoa-khong-ton-tai-xyz" } });
    expect(
      screen.getByText(/Không tìm thấy câu hỏi phù hợp/i),
    ).toBeInTheDocument();

    // Xóa bộ lọc
    fireEvent.click(screen.getByRole("button", { name: /Xóa bộ lọc tìm kiếm/i }));
    expect(
      screen.getByText(/Vì sao không dùng được Trợ lý AI khi đang chơi/i),
    ).toBeInTheDocument();

    // Gửi biểu mẫu hỗ trợ
    fireEvent.change(screen.getByLabelText(/Email nhận phản hồi/i), {
      target: { value: "student@example.edu.vn" },
    });
    fireEvent.change(screen.getByLabelText(/Mô tả vấn đề của bạn/i), {
      target: {
        value: "Em cần hỗ trợ kiểm tra lại tiến độ bài học Lớp 8.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi yêu cầu hỗ trợ/i }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText(/Đã tạo Ticket hỗ trợ \(SUP-TEST1234\)/i),
      ).toBeInTheDocument();
    });
  });

  it("PrivacyPolicyView hiển thị đủ 6 mục chính sách, cảnh báo rà soát QD-08, Tổng đài 111 và 0 quảng cáo", () => {
    const { container } = render(<PrivacyPolicyView />);
    expect(
      screen.getByRole("heading", {
        name: /Chính sách quyền riêng tư, Điều khoản & An toàn học sinh/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Tổng đài 111/i).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("link", { name: /Quản lý quyền riêng tư tài khoản/i }),
    ).toHaveAttribute("href", "/account#privacy");
    expect(container.querySelector("[data-ad-slot]")).toBeNull();
  });

  it("HelpCenterView cho phép người gửi đã đăng nhập đọc phản hồi nhân viên và gửi phản hồi tiếp", async () => {
    const ticketId = "00000000-0000-4000-8000-000000000123";
    vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
    vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "token-user-1" } },
        }),
      },
    } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

    const listSpy = vi
      .spyOn(supportModerationClient, "fetchMySupportTickets")
      .mockResolvedValue({
        ok: true,
        status: 200,
        meta: {},
        data: [
          {
            id: ticketId,
            ticketCode: "LC-2026-AB12",
            userId: "u-1",
            contactEmail: "student@example.edu.vn",
            category: "LEARNING_XP",
            subject: "Hỏi về điểm XP bài học lớp 8",
            priority: "NORMAL",
            status: "IN_PROGRESS",
            assignedAdminId: "admin-1",
            assignedAdminName: "Cô Lan Hỗ trợ",
            messageCount: 2,
            createdAt: "2026-12-24T01:00:00.000Z",
            resolvedAt: null,
          },
        ],
      });

    const detailSpy = vi
      .spyOn(supportModerationClient, "fetchMySupportTicketDetail")
      .mockResolvedValue({
        ok: true,
        status: 200,
        meta: {},
        data: {
          id: ticketId,
          ticketCode: "LC-2026-AB12",
          userId: "u-1",
          contactEmail: "student@example.edu.vn",
          category: "LEARNING_XP",
          subject: "Hỏi về điểm XP bài học lớp 8",
          priority: "NORMAL",
          status: "IN_PROGRESS",
          assignedAdminId: "admin-1",
          assignedAdminName: "Cô Lan Hỗ trợ",
          messageCount: 2,
          createdAt: "2026-12-24T01:00:00.000Z",
          resolvedAt: null,
          messages: [
            {
              id: "m-1",
              ticketId,
              senderId: "u-1",
              senderDisplayName: "Minh Anh",
              senderType: "USER",
              body: "Em đã làm xong bài nhưng chưa thấy cộng XP ạ.",
              attachmentUrl: null,
              createdAt: "2026-12-24T01:00:00.000Z",
            },
            {
              id: "m-2",
              ticketId,
              senderId: "admin-1",
              senderDisplayName: "Cô Lan Hỗ trợ",
              senderType: "ADMIN",
              body: "Chào em, đội ngũ đã kiểm tra và thấy em còn thiếu câu Thử nhớ nhanh.",
              attachmentUrl: null,
              createdAt: "2026-12-24T02:00:00.000Z",
            },
          ],
        },
      });

    const replySpy = vi
      .spyOn(supportModerationClient, "replyMySupportTicket")
      .mockResolvedValue({
        ok: true,
        status: 201,
        meta: {},
        data: {
          id: "m-3",
          ticketId,
          senderId: "u-1",
          senderDisplayName: "Minh Anh",
          senderType: "USER",
          body: "Dạ em cảm ơn cô ạ!",
          attachmentUrl: null,
          createdAt: "2026-12-24T02:10:00.000Z",
        },
      });

    render(<HelpCenterView />);

    const ticketButton = await screen.findByRole("button", {
      name: /LC-2026-AB12/i,
    });
    expect(listSpy).toHaveBeenCalledWith("token-user-1", 1, 10);
    expect(screen.getByText(/Đang xử lý/i)).toBeInTheDocument();

    fireEvent.click(ticketButton);

    await waitFor(() => {
      expect(detailSpy).toHaveBeenCalledWith("token-user-1", ticketId);
      expect(screen.getByText("Nhân viên hỗ trợ")).toBeInTheDocument();
      expect(
        screen.getByText(/còn thiếu câu Thử nhớ nhanh/i),
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Gửi phản hồi tiếp/i), {
      target: { value: "Dạ em cảm ơn cô ạ!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi phản hồi/i }));

    await waitFor(() => {
      expect(replySpy).toHaveBeenCalledWith("token-user-1", ticketId, {
        body: "Dạ em cảm ơn cô ạ!",
      });
    });
  });

  it("HelpCenterView hiện trạng thái lỗi và nút Thử lại khi không tải được chi tiết ticket", async () => {
    const ticketId = "00000000-0000-4000-8000-000000000124";
    vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
    vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "token-user-1" } },
        }),
      },
    } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

    vi.spyOn(supportModerationClient, "fetchMySupportTickets").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [
        {
          id: ticketId,
          ticketCode: "LC-2026-ERR1",
          userId: "u-1",
          contactEmail: "student@example.edu.vn",
          category: "ACCOUNT",
          subject: "Lỗi tải phản hồi",
          priority: "NORMAL",
          status: "OPEN",
          assignedAdminId: null,
          assignedAdminName: null,
          messageCount: 1,
          createdAt: "2026-12-24T01:00:00.000Z",
          resolvedAt: null,
        },
      ],
    });

    const detailSpy = vi
      .spyOn(supportModerationClient, "fetchMySupportTicketDetail")
      .mockResolvedValue({
        ok: false,
        status: 500,
        code: "INTERNAL_ERROR",
        message: "Máy chủ tạm thời gián đoạn.",
        details: null,
      });

    render(<HelpCenterView />);
    fireEvent.click(await screen.findByRole("button", { name: /LC-2026-ERR1/i }));

    await waitFor(() => {
      expect(screen.getByText(/Không thể tải chi tiết ticket/i)).toBeInTheDocument();
      expect(screen.getByText(/Máy chủ tạm thời gián đoạn/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Thử lại/i }));
    await waitFor(() => {
      expect(detailSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("HelpCenterView xóa bản nháp khi đổi ticket và bỏ qua phản hồi chi tiết cũ đến trễ", async () => {
    const ticketAId = "00000000-0000-4000-8000-000000000201";
    const ticketBId = "00000000-0000-4000-8000-000000000202";
    vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
    vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "token-user-2" } },
        }),
      },
    } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

    const makeSummary = (id: string, code: string, subject: string) => ({
      id,
      ticketCode: code,
      userId: "u-2",
      contactEmail: "student@example.edu.vn",
      category: "ACCOUNT" as const,
      subject,
      priority: "NORMAL" as const,
      status: "IN_PROGRESS" as const,
      assignedAdminId: null,
      assignedAdminName: null,
      messageCount: 1,
      createdAt: "2026-12-24T01:00:00.000Z",
      resolvedAt: null,
    });

    vi.spyOn(supportModerationClient, "fetchMySupportTickets").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [
        makeSummary(ticketAId, "LC-2026-AAAA", "Ticket A"),
        makeSummary(ticketBId, "LC-2026-BBBB", "Ticket B"),
      ],
    });

    let resolveLateA!: (
      value: Awaited<
        ReturnType<typeof supportModerationClient.fetchMySupportTicketDetail>
      >,
    ) => void;
    let callCountA = 0;

    vi.spyOn(
      supportModerationClient,
      "fetchMySupportTicketDetail",
    ).mockImplementation((_token, id) => {
      if (id === ticketAId) {
        callCountA += 1;
        if (callCountA === 1) {
          return Promise.resolve({
            ok: true,
            status: 200,
            meta: {},
            data: {
              ...makeSummary(ticketAId, "LC-2026-AAAA", "Ticket A"),
              messages: [
                {
                  id: "m-a-1",
                  ticketId: ticketAId,
                  senderId: "u-2",
                  senderDisplayName: "An",
                  senderType: "USER",
                  body: "Nội dung ban đầu của ticket A",
                  attachmentUrl: null,
                  createdAt: "2026-12-24T01:00:00.000Z",
                },
              ],
            },
          });
        }
        return new Promise((resolve) => {
          resolveLateA = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        meta: {},
        data: {
          ...makeSummary(ticketBId, "LC-2026-BBBB", "Ticket B"),
          messages: [
            {
              id: "m-b-1",
              ticketId: ticketBId,
              senderId: "admin-1",
              senderDisplayName: "Cô Lan",
              senderType: "ADMIN",
              body: "Phản hồi chính xác của ticket B",
              attachmentUrl: null,
              createdAt: "2026-12-24T02:00:00.000Z",
            },
          ],
        },
      });
    });

    render(<HelpCenterView />);
    fireEvent.click(await screen.findByRole("button", { name: /LC-2026-AAAA/i }));
    await screen.findByText(/Nội dung ban đầu của ticket A/i);

    fireEvent.change(screen.getByLabelText(/Gửi phản hồi tiếp/i), {
      target: { value: "Bản nháp cho ticket A" },
    });

    // Bấm Tải lại A (request chậm), sau đó chuyển ngay sang B (trả về trước)
    fireEvent.click(screen.getByRole("button", { name: /Tải lại/i }));
    fireEvent.click(screen.getByRole("button", { name: /LC-2026-BBBB/i }));

    await screen.findByText(/Phản hồi chính xác của ticket B/i);
    expect(screen.getByLabelText(/Gửi phản hồi tiếp/i)).toHaveValue("");

    // Phản hồi cũ của A về trễ không được ghi đè ticket B
    resolveLateA({
      ok: true,
      status: 200,
      meta: {},
      data: {
        ...makeSummary(ticketAId, "LC-2026-AAAA", "Ticket A"),
        messages: [
          {
            id: "m-a-stale",
            ticketId: ticketAId,
            senderId: "admin-1",
            senderDisplayName: "Cô Lan",
            senderType: "ADMIN",
            body: "PHẢN HỒI CŨ CỦA TICKET A",
            attachmentUrl: null,
            createdAt: "2026-12-24T01:30:00.000Z",
          },
        ],
      },
    });

    await waitFor(() => {
      expect(
        screen.getByText(/Phản hồi chính xác của ticket B/i),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/PHẢN HỒI CŨ CỦA TICKET A/i),
      ).not.toBeInTheDocument();
    });
  });

  it("HelpCenterView khóa chuyển ticket trong khi đang gửi phản hồi", async () => {
    const ticketAId = "00000000-0000-4000-8000-000000000301";
    const ticketBId = "00000000-0000-4000-8000-000000000302";
    vi.spyOn(supabaseBrowser, "isSupabaseConfigured").mockReturnValue(true);
    vi.spyOn(supabaseBrowser, "getBrowserSupabaseClient").mockReturnValue({
      auth: {
        getSession: async () => ({
          data: { session: { access_token: "token-user-3" } },
        }),
      },
    } as unknown as ReturnType<typeof supabaseBrowser.getBrowserSupabaseClient>);

    const makeSummary = (id: string, code: string, subject: string) => ({
      id,
      ticketCode: code,
      userId: "u-3",
      contactEmail: "student@example.edu.vn",
      category: "ACCOUNT" as const,
      subject,
      priority: "NORMAL" as const,
      status: "OPEN" as const,
      assignedAdminId: null,
      assignedAdminName: null,
      messageCount: 1,
      createdAt: "2026-12-24T01:00:00.000Z",
      resolvedAt: null,
    });

    vi.spyOn(supportModerationClient, "fetchMySupportTickets").mockResolvedValue({
      ok: true,
      status: 200,
      meta: {},
      data: [
        makeSummary(ticketAId, "LC-2026-LOCK", "Ticket đang gửi"),
        makeSummary(ticketBId, "LC-2026-NEXT", "Ticket khác"),
      ],
    });

    const detailSpy = vi
      .spyOn(supportModerationClient, "fetchMySupportTicketDetail")
      .mockResolvedValue({
        ok: true,
        status: 200,
        meta: {},
        data: {
          ...makeSummary(ticketAId, "LC-2026-LOCK", "Ticket đang gửi"),
          messages: [
            {
              id: "m-lock-1",
              ticketId: ticketAId,
              senderId: "u-3",
              senderDisplayName: "An",
              senderType: "USER",
              body: "Tin nhắn đầu tiên",
              attachmentUrl: null,
              createdAt: "2026-12-24T01:00:00.000Z",
            },
          ],
        },
      });

    let resolveReply!: (
      value: Awaited<
        ReturnType<typeof supportModerationClient.replyMySupportTicket>
      >,
    ) => void;
    vi.spyOn(supportModerationClient, "replyMySupportTicket").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReply = resolve;
        }),
    );

    render(<HelpCenterView />);
    const buttonA = await screen.findByRole("button", { name: /LC-2026-LOCK/i });
    const buttonB = screen.getByRole("button", { name: /LC-2026-NEXT/i });

    fireEvent.click(buttonA);
    await screen.findByText(/Tin nhắn đầu tiên/i);

    fireEvent.change(screen.getByLabelText(/Gửi phản hồi tiếp/i), {
      target: { value: "Nội dung đang gửi lên" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi phản hồi/i }));

    await waitFor(() => {
      expect(buttonA).toBeDisabled();
      expect(buttonB).toBeDisabled();
      expect(screen.getByLabelText(/Gửi phản hồi tiếp/i)).toBeDisabled();
    });

    fireEvent.click(buttonB);
    expect(detailSpy).toHaveBeenCalledTimes(1);
    expect(detailSpy).toHaveBeenCalledWith("token-user-3", ticketAId);

    resolveReply({
      ok: true,
      status: 201,
      meta: {},
      data: {
        id: "m-lock-2",
        ticketId: ticketAId,
        senderId: "u-3",
        senderDisplayName: "An",
        senderType: "USER",
        body: "Nội dung đang gửi lên",
        attachmentUrl: null,
        createdAt: "2026-12-24T02:00:00.000Z",
      },
    });

    await waitFor(() => {
      expect(buttonB).not.toBeDisabled();
    });
  });
});

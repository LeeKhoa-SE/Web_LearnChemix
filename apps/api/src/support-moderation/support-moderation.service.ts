import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ApiSuccessResponse,
  ContentReportItemDto,
  SupportTicketDetailDto,
  SupportTicketMessageDto,
  SupportTicketSummaryDto,
} from "@learnchemix/api-contracts";
import {
  API_ERROR_CODES,
  type AdminHandleReportRequest,
  type AdminReportsQuery,
  type AdminTicketsQuery,
  type AdminUpdateTicketRequest,
  type CreateContentReportRequest,
  type CreateSupportTicketRequest,
  type PaginationQuery,
  type ReplySupportTicketRequest,
} from "@learnchemix/shared-validation";
import {
  AdminAuditActionCode,
  ContentReportReasonCode,
  ContentReportStatus,
  ContentReportTargetType,
  GroupMembershipStatus,
  Prisma,
  StudyGroupStatus,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketSenderType,
  SupportTicketStatus,
  UserStatus,
} from "@prisma/client";
import { AuditLogService } from "../admin/audit-log.service";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import { PrismaService } from "../database/database.module";
import { EmailService } from "../email/email.module";
import { GroupsRealtimeGateway } from "../groups-realtime/groups-realtime.gateway";
import { LeaderboardService } from "../leaderboard/leaderboard.service";

@Injectable()
export class SupportModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly emailService: EmailService,
    private readonly realtimeGateway: GroupsRealtimeGateway,
    private readonly leaderboardService: LeaderboardService,
  ) {}

  async createTicket(
    user: AuthenticatedUser | null,
    body: CreateSupportTicketRequest,
  ): Promise<SupportTicketDetailDto> {
    const ticketCode = `LC-${new Date().getFullYear()}-${randomBytes(3)
      .toString("hex")
      .toUpperCase()}`;
    const priority =
      body.category === "PRIVACY"
        ? SupportTicketPriority.HIGH
        : SupportTicketPriority.NORMAL;

    const created = await this.prisma.supportTicket.create({
      data: {
        ticketCode,
        userId: user?.userId ?? null,
        contactEmail: body.contactEmail.toLowerCase(),
        category: body.category as SupportTicketCategory,
        subject: body.subject,
        priority,
        status: SupportTicketStatus.OPEN,
        messages: {
          create: {
            senderId: user?.userId ?? null,
            senderType: SupportTicketSenderType.USER,
            body: body.body,
            attachmentUrl: body.attachmentUrl ?? null,
          },
        },
      },
      include: {
        assignedAdmin: { select: { displayName: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          include: { sender: { select: { displayName: true } } },
        },
      },
    });

    // Gửi thông báo qua EmailService (không chặn nếu sandbox email chưa cấu hình)
    await this.emailService
      .sendSupportContact({
        referenceId: ticketCode,
        replyEmail: body.contactEmail,
        category: body.category,
        subject: `[${ticketCode}] ${body.subject}`,
        message: body.body,
        submittedAtIso: created.createdAt.toISOString(),
      })
      .catch(() => undefined);

    return this.toTicketDetailDto(created);
  }

  async listMyTickets(
    user: AuthenticatedUser,
    query: PaginationQuery,
  ): Promise<ApiSuccessResponse<SupportTicketSummaryDto[]>> {
    const skip = (query.page - 1) * query.limit;
    const where: Prisma.SupportTicketWhereInput = { userId: user.userId };

    const [total, rows] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({
        where,
        include: {
          assignedAdmin: { select: { displayName: true } },
          _count: { select: { messages: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((r) => this.toTicketSummaryDto(r)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getMyTicketDetail(
    user: AuthenticatedUser,
    ticketId: string,
  ): Promise<SupportTicketDetailDto> {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        assignedAdmin: { select: { displayName: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          include: { sender: { select: { displayName: true } } },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy yêu cầu hỗ trợ.",
      });
    }
    if (ticket.userId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn chỉ được xem yêu cầu hỗ trợ của chính mình.",
      });
    }

    return this.toTicketDetailDto(ticket);
  }

  async replyMyTicket(
    user: AuthenticatedUser,
    ticketId: string,
    body: ReplySupportTicketRequest,
  ): Promise<SupportTicketMessageDto> {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, userId: true, status: true },
    });
    if (!ticket) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy yêu cầu hỗ trợ.",
      });
    }
    if (ticket.userId !== user.userId) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Bạn không có quyền phản hồi yêu cầu hỗ trợ của người khác.",
      });
    }
    if (ticket.status === SupportTicketStatus.CLOSED) {
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Yêu cầu hỗ trợ này đã đóng. Vui lòng tạo yêu cầu mới nếu cần hỗ trợ thêm.",
      });
    }

    const msg = await this.prisma.supportTicketMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: user.userId,
        senderType: SupportTicketSenderType.USER,
        body: body.body,
        attachmentUrl: body.attachmentUrl ?? null,
      },
      include: { sender: { select: { displayName: true } } },
    });

    return this.toTicketMessageDto(msg);
  }

  async createContentReport(
    user: AuthenticatedUser,
    body: CreateContentReportRequest,
  ): Promise<ContentReportItemDto> {
    if (body.targetType === "GROUP_MESSAGE") {
      const msg = await this.prisma.groupMessage.findUnique({
        where: { id: body.targetId },
        select: { id: true, groupId: true },
      });
      if (!msg) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy tin nhắn cần báo cáo.",
        });
      }
      const member = await this.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: msg.groupId, userId: user.userId } },
        select: { membershipStatus: true, leftAt: true },
      });
      if (
        !member ||
        member.membershipStatus !== GroupMembershipStatus.ACTIVE ||
        member.leftAt !== null
      ) {
        throw new ForbiddenException({
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Bạn không phải thành viên của nhóm chứa tin nhắn này.",
        });
      }
    }

    // Báo cáo an toàn trẻ em hoặc ngôn từ không phù hợp tự động vào hàng ưu tiên URGENT (lc-admin-ops)
    const priority =
      body.reasonCode === "CHILD_SAFETY" ||
      body.reasonCode === "INAPPROPRIATE_LANGUAGE"
        ? SupportTicketPriority.URGENT
        : SupportTicketPriority.NORMAL;

    const created = await this.prisma.contentReport.create({
      data: {
        reporterId: user.userId,
        targetType: body.targetType as ContentReportTargetType,
        targetId: body.targetId,
        reasonCode: body.reasonCode as ContentReportReasonCode,
        priority,
        description: body.description,
        status: ContentReportStatus.PENDING,
      },
      include: {
        reporter: { select: { displayName: true } },
        handler: { select: { displayName: true } },
      },
    });

    return this.toReportDto(created, null);
  }

  // ======================= ADMIN OPERATIONS (2FA REQUIRED) =======================

  async listAdminTickets(
    query: AdminTicketsQuery,
  ): Promise<ApiSuccessResponse<SupportTicketSummaryDto[]>> {
    const where: Prisma.SupportTicketWhereInput = {
      ...(query.status ? { status: query.status as SupportTicketStatus } : {}),
      ...(query.priority
        ? { priority: query.priority as SupportTicketPriority }
        : {}),
      ...(query.category
        ? { category: query.category as SupportTicketCategory }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.findMany({
        where,
        include: {
          assignedAdmin: { select: { displayName: true } },
          _count: { select: { messages: true } },
        },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((r) => this.toTicketSummaryDto(r)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getAdminTicketDetail(ticketId: string): Promise<SupportTicketDetailDto> {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        assignedAdmin: { select: { displayName: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          include: { sender: { select: { displayName: true } } },
        },
      },
    });
    if (!ticket) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy ticket hỗ trợ.",
      });
    }
    return this.toTicketDetailDto(ticket);
  }

  async updateAdminTicket(
    admin: AuthenticatedUser,
    ticketId: string,
    body: AdminUpdateTicketRequest,
    ipAddress?: string,
  ): Promise<SupportTicketDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.supportTicket.findUnique({
        where: { id: ticketId },
      });
      if (!existing) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy ticket hỗ trợ.",
        });
      }

      const nextStatus =
        (body.status as SupportTicketStatus | undefined) ?? existing.status;
      const nextPriority =
        (body.priority as SupportTicketPriority | undefined) ??
        existing.priority;
      const nextAssignee = body.assignToMe
        ? admin.userId
        : existing.assignedAdminId;

      await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status: nextStatus,
          priority: nextPriority,
          assignedAdminId: nextAssignee,
          ...(nextStatus === SupportTicketStatus.RESOLVED ||
          nextStatus === SupportTicketStatus.CLOSED
            ? { resolvedAt: new Date() }
            : {}),
        },
      });

      await this.auditLogService.record(
        {
          adminUserId: admin.userId,
          actionCode: AdminAuditActionCode.UPDATE_TICKET,
          entityType: "support_tickets",
          entityId: ticketId,
          beforeSnapshot: {
            status: existing.status,
            priority: existing.priority,
            assignedAdminId: existing.assignedAdminId,
          },
          afterSnapshot: {
            status: nextStatus,
            priority: nextPriority,
            assignedAdminId: nextAssignee,
            reason: body.reason ?? null,
          },
          ipAddress,
        },
        tx,
      );
    });

    return this.getAdminTicketDetail(ticketId);
  }

  async replyAdminTicket(
    admin: AuthenticatedUser,
    ticketId: string,
    body: ReplySupportTicketRequest,
  ): Promise<SupportTicketMessageDto> {
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, status: true },
    });
    if (!ticket) {
      throw new NotFoundException({
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Không tìm thấy ticket hỗ trợ.",
      });
    }

    const msg = await this.prisma.$transaction(async (tx) => {
      if (ticket.status === SupportTicketStatus.OPEN) {
        await tx.supportTicket.update({
          where: { id: ticket.id },
          data: {
            status: SupportTicketStatus.IN_PROGRESS,
            assignedAdminId: admin.userId,
          },
        });
      }
      return tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: admin.userId,
          senderType: SupportTicketSenderType.ADMIN,
          body: body.body,
          attachmentUrl: body.attachmentUrl ?? null,
        },
        include: { sender: { select: { displayName: true } } },
      });
    });

    return this.toTicketMessageDto(msg);
  }

  async listAdminReports(
    query: AdminReportsQuery,
  ): Promise<ApiSuccessResponse<ContentReportItemDto[]>> {
    const where: Prisma.ContentReportWhereInput = {
      ...(query.status ? { status: query.status as ContentReportStatus } : {}),
      ...(query.reasonCode
        ? { reasonCode: query.reasonCode as ContentReportReasonCode }
        : {}),
      ...(query.targetType
        ? { targetType: query.targetType as ContentReportTargetType }
        : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [total, rows] = await Promise.all([
      this.prisma.contentReport.count({ where }),
      this.prisma.contentReport.findMany({
        where,
        include: {
          reporter: { select: { displayName: true } },
          handler: { select: { displayName: true } },
        },
        orderBy: [{ status: "asc" }, { priority: "desc" }, { createdAt: "desc" }],
        skip,
        take: query.limit,
      }),
    ]);

    // Nạp nhanh preview cho GROUP_MESSAGE
    const msgIds = rows
      .filter((r) => r.targetType === ContentReportTargetType.GROUP_MESSAGE)
      .map((r) => r.targetId);
    const msgs =
      msgIds.length > 0
        ? await this.prisma.groupMessage.findMany({
            where: { id: { in: msgIds } },
            select: { id: true, content: true, isHiddenByMod: true },
          })
        : [];
    const msgMap = new Map(
      msgs.map((m) => [
        m.id,
        m.isHiddenByMod ? "[Đã ẩn bởi kiểm duyệt]" : m.content.slice(0, 180),
      ]),
    );

    return {
      data: rows.map((r) =>
        this.toReportDto(
          r,
          r.targetType === ContentReportTargetType.GROUP_MESSAGE
            ? (msgMap.get(r.targetId) ?? null)
            : null,
        ),
      ),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  /**
   * Xử lý báo cáo vi phạm an toàn học sinh (SUPER_ADMIN & SUPPORT_AGENT 2FA):
   * - Bắt buộc resolutionNote và ghi `admin_audit_logs` trong cùng transaction.
   * - Hành động `SUSPEND_USER` chỉ dành riêng cho `SUPER_ADMIN` (`QD-04`).
   */
  async handleAdminReport(
    admin: AuthenticatedUser,
    reportId: string,
    body: AdminHandleReportRequest,
    ipAddress?: string,
  ): Promise<ContentReportItemDto> {
    if (
      body.action === "SUSPEND_USER" &&
      !admin.roles.includes("SUPER_ADMIN")
    ) {
      throw new ForbiddenException({
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Chỉ SUPER_ADMIN mới được khóa tài khoản người dùng (QD-04).",
      });
    }

    let hiddenMessageEvent: {
      groupId: string;
      roomId: string | null;
      messageId: string;
    } | null = null;
    let suspendedUserId: string | null = null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const report = await tx.contentReport.findUnique({
        where: { id: reportId },
      });
      if (!report) {
        throw new NotFoundException({
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Không tìm thấy báo cáo vi phạm.",
        });
      }

      if (body.action === "HIDE_MESSAGE") {
        if (report.targetType !== ContentReportTargetType.GROUP_MESSAGE) {
          throw new BadRequestException({
            code: API_ERROR_CODES.VALIDATION_FAILED,
            message: "Hành động HIDE_MESSAGE chỉ áp dụng cho báo cáo tin nhắn nhóm.",
          });
        }
        const msg = await tx.groupMessage.findUnique({
          where: { id: report.targetId },
          select: { id: true, groupId: true, roomId: true, isHiddenByMod: true },
        });
        if (msg && !msg.isHiddenByMod) {
          await tx.groupMessage.update({
            where: { id: msg.id },
            data: { isHiddenByMod: true },
          });
          hiddenMessageEvent = {
            groupId: msg.groupId,
            roomId: msg.roomId,
            messageId: msg.id,
          };
          await this.auditLogService.record(
            {
              adminUserId: admin.userId,
              actionCode: AdminAuditActionCode.HIDE_MESSAGE,
              entityType: "group_messages",
              entityId: msg.id,
              beforeSnapshot: { isHiddenByMod: false },
              afterSnapshot: {
                isHiddenByMod: true,
                reportId: report.id,
                reason: body.resolutionNote,
              },
              ipAddress,
            },
            tx,
          );
        }
      } else if (body.action === "REMOVE_GROUP_MEMBER") {
        if (report.targetType === ContentReportTargetType.GROUP_MESSAGE) {
          const msg = await tx.groupMessage.findUnique({
            where: { id: report.targetId },
            select: { groupId: true, senderId: true },
          });
          if (msg) {
            await tx.groupMember.updateMany({
              where: { groupId: msg.groupId, userId: msg.senderId },
              data: {
                membershipStatus: GroupMembershipStatus.REJECTED,
                leftAt: new Date(),
              },
            });
          }
        }
      } else if (body.action === "LOCK_GROUP") {
        let groupIdToLock: string | null = null;
        if (report.targetType === ContentReportTargetType.STUDY_GROUP) {
          groupIdToLock = report.targetId;
        } else if (report.targetType === ContentReportTargetType.GROUP_MESSAGE) {
          const msg = await tx.groupMessage.findUnique({
            where: { id: report.targetId },
            select: { groupId: true },
          });
          groupIdToLock = msg?.groupId ?? null;
        }
        if (groupIdToLock) {
          await tx.studyGroup.update({
            where: { id: groupIdToLock },
            data: { status: StudyGroupStatus.LOCKED, isChatLocked: true },
          });
        }
      } else if (body.action === "SUSPEND_USER") {
        let targetUid: string | null = null;
        if (report.targetType === ContentReportTargetType.USER) {
          targetUid = report.targetId;
        } else if (report.targetType === ContentReportTargetType.GROUP_MESSAGE) {
          const msg = await tx.groupMessage.findUnique({
            where: { id: report.targetId },
            select: { senderId: true },
          });
          targetUid = msg?.senderId ?? null;
        }
        if (targetUid && targetUid !== admin.userId) {
          await tx.user.update({
            where: { id: targetUid },
            data: { status: UserStatus.SUSPENDED },
          });
          suspendedUserId = targetUid;
          await this.auditLogService.record(
            {
              adminUserId: admin.userId,
              actionCode: AdminAuditActionCode.UPDATE_USER_STATUS,
              entityType: "users",
              entityId: targetUid,
              beforeSnapshot: { status: UserStatus.ACTIVE },
              afterSnapshot: {
                status: UserStatus.SUSPENDED,
                reportId: report.id,
                reason: body.resolutionNote,
              },
              ipAddress,
            },
            tx,
          );
        }
      }

      const nextReport = await tx.contentReport.update({
        where: { id: report.id },
        data: {
          status: body.status as ContentReportStatus,
          handledBy: admin.userId,
          resolutionNote: body.resolutionNote,
          resolvedAt:
            body.status === "ACTION_TAKEN" || body.status === "DISMISSED"
              ? new Date()
              : null,
        },
        include: {
          reporter: { select: { displayName: true } },
          handler: { select: { displayName: true } },
        },
      });

      await this.auditLogService.record(
        {
          adminUserId: admin.userId,
          actionCode: AdminAuditActionCode.RESOLVE_CONTENT_REPORT,
          entityType: "content_reports",
          entityId: report.id,
          beforeSnapshot: { status: report.status },
          afterSnapshot: {
            status: body.status,
            action: body.action,
            resolutionNote: body.resolutionNote,
          },
          ipAddress,
        },
        tx,
      );

      return nextReport;
    });

    if (hiddenMessageEvent) {
      const evt: { groupId: string; roomId: string | null; messageId: string } =
        hiddenMessageEvent;
      this.realtimeGateway.emitMessageHidden(
        evt.groupId,
        evt.roomId,
        evt.messageId,
      );
    }
    if (suspendedUserId) {
      await this.leaderboardService.syncUserScoresSafe(suspendedUserId);
    }

    return this.toReportDto(updated, null);
  }

  private toTicketSummaryDto(r: {
    id: string;
    ticketCode: string;
    userId: string | null;
    contactEmail: string;
    category: SupportTicketCategory;
    subject: string;
    priority: SupportTicketPriority;
    status: SupportTicketStatus;
    assignedAdminId: string | null;
    assignedAdmin: { displayName: string } | null;
    createdAt: Date;
    resolvedAt: Date | null;
    _count: { messages: number };
  }): SupportTicketSummaryDto {
    return {
      id: r.id,
      ticketCode: r.ticketCode,
      userId: r.userId,
      contactEmail: r.contactEmail,
      category: r.category,
      subject: r.subject,
      priority: r.priority,
      status: r.status,
      assignedAdminId: r.assignedAdminId,
      assignedAdminName: r.assignedAdmin?.displayName ?? null,
      messageCount: r._count.messages,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    };
  }

  private toTicketMessageDto(m: {
    id: string;
    ticketId: string;
    senderId: string | null;
    sender: { displayName: string } | null;
    senderType: SupportTicketSenderType;
    body: string;
    attachmentUrl: string | null;
    createdAt: Date;
  }): SupportTicketMessageDto {
    return {
      id: m.id,
      ticketId: m.ticketId,
      senderId: m.senderId,
      senderDisplayName: m.sender?.displayName ?? null,
      senderType: m.senderType,
      body: m.body,
      attachmentUrl: m.attachmentUrl,
      createdAt: m.createdAt.toISOString(),
    };
  }

  private toTicketDetailDto(r: {
    id: string;
    ticketCode: string;
    userId: string | null;
    contactEmail: string;
    category: SupportTicketCategory;
    subject: string;
    priority: SupportTicketPriority;
    status: SupportTicketStatus;
    assignedAdminId: string | null;
    assignedAdmin: { displayName: string } | null;
    createdAt: Date;
    resolvedAt: Date | null;
    messages: Array<{
      id: string;
      ticketId: string;
      senderId: string | null;
      sender: { displayName: string } | null;
      senderType: SupportTicketSenderType;
      body: string;
      attachmentUrl: string | null;
      createdAt: Date;
    }>;
  }): SupportTicketDetailDto {
    return {
      id: r.id,
      ticketCode: r.ticketCode,
      userId: r.userId,
      contactEmail: r.contactEmail,
      category: r.category,
      subject: r.subject,
      priority: r.priority,
      status: r.status,
      assignedAdminId: r.assignedAdminId,
      assignedAdminName: r.assignedAdmin?.displayName ?? null,
      messageCount: r.messages.length,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      messages: r.messages.map((m) => this.toTicketMessageDto(m)),
    };
  }

  private toReportDto(
    r: {
      id: string;
      reporterId: string;
      reporter: { displayName: string };
      targetType: ContentReportTargetType;
      targetId: string;
      reasonCode: ContentReportReasonCode;
      priority: SupportTicketPriority;
      description: string;
      status: ContentReportStatus;
      handledBy: string | null;
      handler: { displayName: string } | null;
      resolutionNote: string | null;
      createdAt: Date;
      resolvedAt: Date | null;
    },
    targetPreview: string | null,
  ): ContentReportItemDto {
    return {
      id: r.id,
      reporterId: r.reporterId,
      reporterDisplayName: r.reporter.displayName,
      targetType: r.targetType,
      targetId: r.targetId,
      targetPreview,
      reasonCode: r.reasonCode,
      priority: r.priority,
      description: r.description,
      status: r.status,
      handledBy: r.handledBy,
      handlerDisplayName: r.handler?.displayName ?? null,
      resolutionNote: r.resolutionNote,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
    };
  }
}

import type {
  AdminUserDetailDto,
  ContentReportItemDto,
  SupportTicketDetailDto,
  SupportTicketMessageDto,
  SupportTicketSummaryDto,
} from "@learnchemix/api-contracts";
import type {
  AdminHandleReportRequest,
  AdminReportsQuery,
  AdminTicketsQuery,
  AdminUpdateTicketRequest,
  CreateContentReportRequest,
  CreateSupportTicketRequest,
  ReplySupportTicketRequest,
} from "@learnchemix/shared-validation";
import { apiRequest, type ApiResult } from "./client";

export function createSupportTicket(
  body: CreateSupportTicketRequest,
  accessToken?: string,
): Promise<ApiResult<SupportTicketDetailDto>> {
  return apiRequest<SupportTicketDetailDto>("/support/tickets", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchMySupportTickets(
  accessToken: string,
  page = 1,
  limit = 10,
): Promise<ApiResult<SupportTicketSummaryDto[]>> {
  return apiRequest<SupportTicketSummaryDto[]>("/support/tickets/me", {
    accessToken,
    query: { page, limit },
  });
}

export function fetchMySupportTicketDetail(
  accessToken: string,
  ticketId: string,
): Promise<ApiResult<SupportTicketDetailDto>> {
  return apiRequest<SupportTicketDetailDto>(`/support/tickets/${ticketId}`, {
    accessToken,
  });
}

export function replyMySupportTicket(
  accessToken: string,
  ticketId: string,
  body: ReplySupportTicketRequest,
): Promise<ApiResult<SupportTicketMessageDto>> {
  return apiRequest<SupportTicketMessageDto>(
    `/support/tickets/${ticketId}/messages`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function submitContentReport(
  accessToken: string,
  body: CreateContentReportRequest,
): Promise<ApiResult<ContentReportItemDto>> {
  return apiRequest<ContentReportItemDto>("/reports", {
    method: "POST",
    accessToken,
    body,
  });
}

export function fetchAdminTickets(
  accessToken: string,
  query: Partial<AdminTicketsQuery> = {},
): Promise<ApiResult<SupportTicketSummaryDto[]>> {
  return apiRequest<SupportTicketSummaryDto[]>("/admin/tickets", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      status: query.status,
      priority: query.priority,
      category: query.category,
    },
  });
}

export function fetchAdminTicketDetail(
  accessToken: string,
  ticketId: string,
): Promise<ApiResult<SupportTicketDetailDto>> {
  return apiRequest<SupportTicketDetailDto>(`/admin/tickets/${ticketId}`, {
    accessToken,
  });
}

export function updateAdminTicket(
  accessToken: string,
  ticketId: string,
  body: AdminUpdateTicketRequest,
): Promise<ApiResult<SupportTicketDetailDto>> {
  return apiRequest<SupportTicketDetailDto>(`/admin/tickets/${ticketId}`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function replyAdminTicket(
  accessToken: string,
  ticketId: string,
  body: ReplySupportTicketRequest,
): Promise<ApiResult<SupportTicketMessageDto>> {
  return apiRequest<SupportTicketMessageDto>(
    `/admin/tickets/${ticketId}/messages`,
    {
      method: "POST",
      accessToken,
      body,
    },
  );
}

export function fetchAdminReports(
  accessToken: string,
  query: Partial<AdminReportsQuery> = {},
): Promise<ApiResult<ContentReportItemDto[]>> {
  return apiRequest<ContentReportItemDto[]>("/admin/reports", {
    accessToken,
    query: {
      page: query.page,
      limit: query.limit,
      status: query.status,
      reasonCode: query.reasonCode,
      targetType: query.targetType,
    },
  });
}

export function handleAdminReport(
  accessToken: string,
  reportId: string,
  body: AdminHandleReportRequest,
): Promise<ApiResult<ContentReportItemDto>> {
  return apiRequest<ContentReportItemDto>(`/admin/reports/${reportId}/handle`, {
    method: "PATCH",
    accessToken,
    body,
  });
}

export function fetchAdminUserDetail(
  accessToken: string,
  userId: string,
): Promise<ApiResult<AdminUserDetailDto>> {
  return apiRequest<AdminUserDetailDto>(`/admin/users/${userId}`, {
    accessToken,
  });
}

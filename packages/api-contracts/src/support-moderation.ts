import type { AdminAuditActionCode, RoleCode, UserStatus } from "./auth";

export type SupportTicketCategory =
  | "ACCOUNT"
  | "LEARNING_XP"
  | "GROUP"
  | "TECHNICAL"
  | "PRIVACY";
export type SupportTicketPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type SupportTicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export type SupportTicketSenderType = "USER" | "ADMIN" | "SYSTEM";

export type ContentReportTargetType =
  | "GROUP_MESSAGE"
  | "STUDY_GROUP"
  | "LESSON"
  | "USER";
export type ContentReportReasonCode =
  | "INAPPROPRIATE_LANGUAGE"
  | "SPAM"
  | "CHEATING"
  | "WRONG_CONTENT"
  | "CHILD_SAFETY";
export type ContentReportStatus =
  | "PENDING"
  | "REVIEWING"
  | "ACTION_TAKEN"
  | "DISMISSED";

export interface SupportTicketMessageDto {
  id: string;
  ticketId: string;
  senderId: string | null;
  senderDisplayName: string | null;
  senderType: SupportTicketSenderType;
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
}

export interface SupportTicketSummaryDto {
  id: string;
  ticketCode: string;
  userId: string | null;
  contactEmail: string;
  category: SupportTicketCategory;
  subject: string;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  assignedAdminId: string | null;
  assignedAdminName: string | null;
  messageCount: number;
  createdAt: string;
  resolvedAt: string | null;
}

export interface SupportTicketDetailDto extends SupportTicketSummaryDto {
  messages: SupportTicketMessageDto[];
}

export interface ContentReportItemDto {
  id: string;
  reporterId: string;
  reporterDisplayName: string;
  targetType: ContentReportTargetType;
  targetId: string;
  targetPreview: string | null;
  reasonCode: ContentReportReasonCode;
  priority: SupportTicketPriority;
  description: string;
  status: ContentReportStatus;
  handledBy: string | null;
  handlerDisplayName: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminUserDetailDto {
  id: string;
  displayName: string;
  email: string | null;
  status: UserStatus;
  roles: RoleCode[];
  gradeName: string | null;
  isUnder16: boolean;
  parentalConsentStatus: string | null;
  teacherVerificationStatus: string | null;
  totalXp: number;
  currentStreakDays: number;
  lessonsCompletedCount: number;
  gamesCompletedCount: number;
  quizAttemptsCount: number;
  activePlanCode: string;
  activePlanExpiresAt: string | null;
  reportsAgainstCount: number;
  createdAt: string;
  lastActiveAt: string | null;
  canManageRolesAndXp: boolean;
}

export interface AdminAuditLogItemDto {
  id: string;
  adminUserId: string;
  adminDisplayName: string;
  actionCode: AdminAuditActionCode;
  entityType: string;
  entityId: string;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

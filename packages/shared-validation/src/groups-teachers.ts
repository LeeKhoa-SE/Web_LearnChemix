import { z } from "zod";
import { paginationQuerySchema } from "./pagination";

export const assignmentTypeSchema = z.enum([
  "QUIZ",
  "LESSON",
  "GAME_LEVEL",
  "EXPERIMENT",
]);

export const assignmentStatusSchema = z.enum(["OPEN", "CLOSED"]);

export const createStudyGroupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Tên nhóm/lớp học tối thiểu 3 ký tự.")
      .max(150, "Tên nhóm/lớp học tối đa 150 ký tự."),
    codeBadge: z
      .string()
      .trim()
      .min(2, "Mã hiển thị tối thiểu 2 ký tự.")
      .max(16, "Mã hiển thị tối đa 16 ký tự.")
      .regex(/^[A-Za-z0-9_-]+$/, "Mã hiển thị chỉ gồm chữ cái, số, dấu - hoặc _."),
    gradeId: z.string().uuid("Khối lớp không hợp lệ."),
    focusTopicId: z.string().uuid("Chuyên đề không hợp lệ.").nullable().optional(),
    maxMembers: z.number().int().min(2).max(200).default(50),
    isChatLocked: z.boolean().default(false),
    requireMemberApproval: z.boolean().default(false),
    autoRemindDue: z.boolean().default(true),
  })
  .strict();

export const updateGroupSettingsSchema = z
  .object({
    name: z.string().trim().min(3).max(150).optional(),
    maxMembers: z.number().int().min(2).max(200).optional(),
    isChatLocked: z.boolean().optional(),
    requireMemberApproval: z.boolean().optional(),
    autoRemindDue: z.boolean().optional(),
    status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  })
  .strict();

export const joinGroupByCodeSchema = z
  .object({
    inviteCode: z
      .string()
      .trim()
      .min(6, "Mã mời không hợp lệ.")
      .max(32, "Mã mời không hợp lệ.")
      .transform((v) => v.toUpperCase()),
  })
  .strict();

export const decideGroupMemberSchema = z
  .object({
    decision: z.enum(["APPROVE", "REJECT", "REMOVE"]),
  })
  .strict();

export const groupsListQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const createTeacherAssignmentSchema = z
  .object({
    groupId: z.string().uuid("Lớp học không hợp lệ."),
    assignmentType: assignmentTypeSchema,
    targetId: z.string().uuid("Học liệu/bộ Quiz giao bài không hợp lệ."),
    title: z
      .string()
      .trim()
      .min(3, "Tiêu đề bài tập tối thiểu 3 ký tự.")
      .max(200, "Tiêu đề bài tập tối đa 200 ký tự."),
    instructions: z.string().trim().max(2000).nullable().optional(),
    maxAttempts: z.number().int().min(1).max(20).default(1),
    shuffleQuestions: z.boolean().default(false),
    shuffleOptions: z.boolean().default(false),
    dueAt: z
      .string()
      .datetime({ message: "Thời hạn nộp bài phải là ISO datetime hợp lệ." })
      .nullable()
      .optional(),
    showAnswersAfterDue: z.boolean().default(false),
  })
  .strict();

export const updateAssignmentStatusSchema = z
  .object({
    status: assignmentStatusSchema,
  })
  .strict();

export const updateSubmissionFeedbackSchema = z
  .object({
    teacherFeedback: z.string().trim().max(1000).nullable(),
  })
  .strict();

export const startQuizAttemptBodySchema = z
  .object({
    assignmentId: z.string().uuid("ID bài tập giao không hợp lệ.").optional(),
  })
  .strict()
  .optional()
  .default({});

export const studentAssignmentsQuerySchema = paginationQuerySchema
  .extend({
    onlyOpen: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
  })
  .strict();

/**
 * Chống Excel Formula Injection (lc-quiz-teacher):
 * Mọi chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t` hoặc `\r` phải được thoát bằng dấu nháy đơn `'`.
 */
export function escapeExcelFormulaCell(value: string): string {
  const trimmedLeadingNull = value.replace(/\0/g, "");
  if (/^[=+\-@\t\r]/.test(trimmedLeadingNull)) {
    return `'${trimmedLeadingNull}`;
  }
  return trimmedLeadingNull;
}

/**
 * Xáo trộn xác định (deterministic) dựa trên hạt giống (ví dụ `attemptId`)
 * cho `shuffle_questions` / `shuffle_options` (QD-22) để tải lại trang vẫn giữ nguyên thứ tự.
 */
export function deterministicShuffleItems<T>(
  items: readonly T[],
  seed: string,
): T[] {
  const result = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const nextRand = (): number => {
    hash += 0x6d2b79f5;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return result;
}

export type CreateStudyGroupRequest = z.infer<typeof createStudyGroupSchema>;
export type UpdateGroupSettingsRequest = z.infer<
  typeof updateGroupSettingsSchema
>;
export type JoinGroupByCodeRequest = z.infer<typeof joinGroupByCodeSchema>;
export type DecideGroupMemberRequest = z.infer<typeof decideGroupMemberSchema>;
export type GroupsListQuery = z.infer<typeof groupsListQuerySchema>;
export type CreateTeacherAssignmentRequest = z.infer<
  typeof createTeacherAssignmentSchema
>;
export type UpdateAssignmentStatusRequest = z.infer<
  typeof updateAssignmentStatusSchema
>;
export type UpdateSubmissionFeedbackRequest = z.infer<
  typeof updateSubmissionFeedbackSchema
>;
export type StartQuizAttemptBody = z.infer<typeof startQuizAttemptBodySchema>;
export type StudentAssignmentsQuery = z.infer<
  typeof studentAssignmentsQuerySchema
>;

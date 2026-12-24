import { z } from "zod";
import { safeHttpsUrlSchema } from "./auth";
import { extractYouTubeVideoId } from "./chemistry";
import { paginationQuerySchema } from "./pagination";

export const lessonStatusSchema = z.enum([
  "DRAFT",
  "IN_REVIEW",
  "PUBLISHED",
  "ARCHIVED",
]);

export const lessonResourceTypeSchema = z.enum([
  "YOUTUBE_VIDEO",
  "PDF_DOCUMENT",
  "DOCX_WORKSHEET",
  "SLIDE",
  "LESSON_PLAN",
  "TEACHER_ANSWER_KEY",
  "EXTERNAL_LINK",
]);

export const accessTierSchema = z.enum(["FREE", "PREMIUM"]);

export const resourceAudienceSchema = z.enum(["ALL", "TEACHER_ONLY"]);

export const lessonProgressStatusSchema = z.enum([
  "NOT_STARTED",
  "IN_PROGRESS",
  "COMPLETED",
]);

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Slug tối thiểu 3 ký tự")
  .max(150, "Slug tối đa 150 ký tự")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug chỉ chứa chữ thường không dấu, số và dấu gạch ngang",
  );

export const safeStorageKeySchema = z
  .string()
  .trim()
  .min(3, "Storage key tối thiểu 3 ký tự")
  .max(500, "Storage key tối đa 500 ký tự")
  .refine(
    (val) => !val.startsWith("/") && !val.includes("..") && !val.includes("\\"),
    "Storage key không hợp lệ",
  );

// --- JSONB schemas (bắt buộc theo lc-database-migration) ---
export const learningObjectivesJsonSchema = z
  .array(z.string().trim().min(3, "Mục tiêu tối thiểu 3 ký tự").max(300))
  .max(15, "Tối đa 15 mục tiêu học tập");

export const chemicalEquationItemSchema = z
  .object({
    equation: z
      .string()
      .trim()
      .min(3, "Phương trình quá ngắn")
      .max(300, "Phương trình tối đa 300 ký tự"),
    latex: z.string().trim().max(400).optional(),
    condition: z.string().trim().max(100).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export type ChemicalEquationItem = z.infer<typeof chemicalEquationItemSchema>;

export const chemicalEquationsJsonSchema = z
  .array(chemicalEquationItemSchema)
  .max(20, "Tối đa 20 phương trình trong một mục");

export const quickCheckOptionKeySchema = z.enum(["A", "B", "C", "D"]);

export const quickCheckOptionSchema = z
  .object({
    key: quickCheckOptionKeySchema,
    text: z.string().trim().min(1, "Nội dung đáp án không được trống").max(300),
    isCorrect: z.boolean(),
  })
  .strict();

export const quickCheckQuestionJsonSchema = z
  .object({
    prompt: z.string().trim().min(5, "Câu hỏi tối thiểu 5 ký tự").max(500),
    options: z
      .array(quickCheckOptionSchema)
      .min(2, "Cần ít nhất 2 phương án")
      .max(4, "Tối đa 4 phương án A/B/C/D"),
    explanation: z
      .string()
      .trim()
      .min(5, "Lời giải thích tối thiểu 5 ký tự")
      .max(1000),
  })
  .strict()
  .superRefine((data, ctx) => {
    const keys = data.options.map((o) => o.key);
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "Mã đáp án A/B/C/D không được trùng lặp",
      });
    }
    const correctCount = data.options.filter((o) => o.isCorrect).length;
    if (correctCount !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "Câu Thử nhớ nhanh phải có đúng 1 đáp án đúng",
      });
    }
  });

export type QuickCheckQuestionJson = z.infer<typeof quickCheckQuestionJsonSchema>;

export const completedSectionIdsJsonSchema = z
  .array(z.string().uuid())
  .max(100);

// --- Learner Query & Mutation Schemas ---
export const topicsQuerySchema = z
  .object({
    gradeId: z.string().uuid().optional(),
    gradeCode: z
      .enum(["GRADE_8", "GRADE_9", "GRADE_10", "GRADE_11", "GRADE_12"])
      .optional(),
  })
  .strict();

export type TopicsQuery = z.infer<typeof topicsQuerySchema>;

export const lessonsListQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    gradeCode: z
      .enum(["GRADE_8", "GRADE_9", "GRADE_10", "GRADE_11", "GRADE_12"])
      .optional(),
    topicId: z.string().uuid().optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type LessonsListQuery = z.infer<typeof lessonsListQuerySchema>;

export const submitQuickCheckSchema = z
  .object({
    selectedOptionKey: quickCheckOptionKeySchema,
  })
  .strict();

export type SubmitQuickCheckRequest = z.infer<typeof submitQuickCheckSchema>;

export const updateLessonProgressSchema = z
  .object({
    lastSectionId: z.string().uuid().nullable().optional(),
    completedSectionIds: completedSectionIdsJsonSchema,
  })
  .strict();

export type UpdateLessonProgressRequest = z.infer<
  typeof updateLessonProgressSchema
>;

// --- Admin CMS Schemas ---
export const adminCreateTopicSchema = z
  .object({
    gradeId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(1000).nullable().optional(),
    moleculeIconCode: z.string().trim().max(32).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export type AdminCreateTopicRequest = z.infer<typeof adminCreateTopicSchema>;

export const adminUpdateTopicSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    moleculeIconCode: z.string().trim().max(32).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).max(999).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type AdminUpdateTopicRequest = z.infer<typeof adminUpdateTopicSchema>;

export const adminLessonsQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    status: lessonStatusSchema.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type AdminLessonsQuery = z.infer<typeof adminLessonsQuerySchema>;

export const adminCreateLessonSchema = z
  .object({
    topicId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().trim().min(3, "Tiêu đề tối thiểu 3 ký tự").max(250),
    summary: z.string().trim().min(10, "Tóm tắt tối thiểu 10 ký tự").max(2000),
    learningObjectives: learningObjectivesJsonSchema.default([]),
    estimatedMinutes: z.coerce.number().int().min(1).max(240).default(15),
    xpReward: z.coerce.number().int().min(0).max(500).default(30),
  })
  .strict();

export type AdminCreateLessonRequest = z.infer<typeof adminCreateLessonSchema>;

export const adminUpdateLessonSchema = z
  .object({
    topicId: z.string().uuid().optional(),
    title: z.string().trim().min(3).max(250).optional(),
    summary: z.string().trim().min(10).max(2000).optional(),
    learningObjectives: learningObjectivesJsonSchema.optional(),
    estimatedMinutes: z.coerce.number().int().min(1).max(240).optional(),
    xpReward: z.coerce.number().int().min(0).max(500).optional(),
  })
  .strict();

export type AdminUpdateLessonRequest = z.infer<typeof adminUpdateLessonSchema>;

export const adminLessonSectionInputSchema = z
  .object({
    orderIndex: z.coerce.number().int().min(1).max(100),
    title: z.string().trim().min(2).max(200),
    contentMarkdown: z.string().trim().min(10, "Nội dung mục tối thiểu 10 ký tự").max(20000),
    chemicalEquations: chemicalEquationsJsonSchema.default([]),
    quickTip: z.string().trim().max(500).nullable().optional(),
    quickCheckQuestion: quickCheckQuestionJsonSchema.nullable().optional(),
  })
  .strict();

export const adminReplaceLessonSectionsSchema = z
  .object({
    sections: z
      .array(adminLessonSectionInputSchema)
      .max(50, "Tối đa 50 mục nội dung")
      .refine(
        (items) =>
          new Set(items.map((item) => item.orderIndex)).size === items.length,
        "Thứ tự orderIndex giữa các mục không được trùng lặp",
      ),
  })
  .strict();

export type AdminReplaceLessonSectionsRequest = z.infer<
  typeof adminReplaceLessonSectionsSchema
>;

export const adminCreateLessonResourceSchema = z
  .object({
    resourceType: lessonResourceTypeSchema,
    accessTier: accessTierSchema.default("FREE"),
    audience: resourceAudienceSchema.default("ALL"),
    title: z.string().trim().min(3).max(250),
    storageKey: safeStorageKeySchema.nullable().optional(),
    externalUrl: safeHttpsUrlSchema.nullable().optional(),
    fileSizeBytes: z.coerce.number().int().min(1).max(104857600).nullable().optional(),
    pageCount: z.coerce.number().int().min(1).max(2000).nullable().optional(),
    durationSeconds: z.coerce.number().int().min(1).max(36000).nullable().optional(),
    providerChannel: z.string().trim().max(150).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.resourceType === "YOUTUBE_VIDEO") {
      if (!data.externalUrl || !extractYouTubeVideoId(data.externalUrl)) {
        ctx.addIssue({
          code: "custom",
          path: ["externalUrl"],
          message:
            "Link YouTube không hợp lệ (chỉ chấp nhận URL YouTube trích xuất được video ID 11 ký tự)",
        });
      }
      return;
    }

    if (data.resourceType === "EXTERNAL_LINK") {
      if (!data.externalUrl) {
        ctx.addIssue({
          code: "custom",
          path: ["externalUrl"],
          message: "Tài nguyên liên kết ngoài bắt buộc có đường dẫn https://",
        });
      }
      return;
    }

    if (!data.storageKey) {
      ctx.addIssue({
        code: "custom",
        path: ["storageKey"],
        message: "Tài liệu tải về bắt buộc có storageKey trong bucket riêng tư",
      });
    }
  });

export type AdminCreateLessonResourceRequest = z.infer<
  typeof adminCreateLessonResourceSchema
>;

export const adminUpdateLessonStatusSchema = z
  .object({
    status: lessonStatusSchema,
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export type AdminUpdateLessonStatusRequest = z.infer<
  typeof adminUpdateLessonStatusSchema
>;

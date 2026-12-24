import { z } from "zod";
import { safeHttpsUrlSchema } from "./auth";
import { extractYouTubeVideoId } from "./chemistry";
import { quickCheckQuestionJsonSchema, slugSchema } from "./lessons";
import { paginationQuerySchema } from "./pagination";

export const VISUAL_STATE_KEYS = [
  "IDLE_BEAKER",
  "CLEAR_SOLUTION",
  "BLUE_CUSO4_SOLUTION",
  "PINK_PHENOLPHTHALEIN",
  "GREEN_FECL2_SOLUTION",
  "YELLOW_BROWN_FECL3",
  "GAS_BUBBLES_H2",
  "GAS_BUBBLES_CO2",
  "YELLOW_GREEN_CL2_GAS",
  "WHITE_PRECIPITATE_BASO4",
  "WHITE_PRECIPITATE_AGCL",
  "BLUE_PRECIPITATE_CUOH2",
  "REDDISH_BROWN_PRECIPITATE_FEOH3",
  "BRIGHT_WHITE_FLAME_MG",
  "BROWN_SMOKE_FECL3",
  "COPPER_DEPOSIT_ON_IRON",
] as const;

export type VisualStateKey = (typeof VISUAL_STATE_KEYS)[number];

export interface VisualStateDefinition {
  key: VisualStateKey;
  label: string;
  badgeText: string;
  textDescription: string;
  liquidColor: string | null;
  liquidLevel: number;
  gasEffect: "none" | "bubbles_clear" | "gas_yellow_green" | "smoke_brown";
  precipitateEffect: "none" | "white" | "blue" | "reddish_brown";
  flameEffect: "none" | "bright_white";
  solidPiece: "none" | "zinc" | "iron_nail_copper";
}

/**
 * Bảng ánh xạ trạng thái thí nghiệm 2D có kiểu (lc-lessons-experiments).
 * Mọi trạng thái đều có mô tả bằng chữ và ký hiệu hình học bổ trợ (không chỉ dựa vào màu sắc).
 */
export const VISUAL_STATE_REGISTRY: Record<VisualStateKey, VisualStateDefinition> = {
  IDLE_BEAKER: {
    key: "IDLE_BEAKER",
    label: "Bình phản ứng trống",
    badgeText: "Chưa có chất",
    textDescription: "Ống nghiệm / bình phản ứng khô, trong suốt, sẵn sàng chuẩn bị hóa chất.",
    liquidColor: null,
    liquidLevel: 0,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  CLEAR_SOLUTION: {
    key: "CLEAR_SOLUTION",
    label: "Dung dịch trong suốt không màu",
    badgeText: "Dung dịch không màu",
    textDescription: "Dung dịch đồng nhất, trong suốt, không màu (VD: HCl loãng, NaOH, NaCl).",
    liquidColor: "rgba(186, 230, 253, 0.45)",
    liquidLevel: 0.48,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  BLUE_CUSO4_SOLUTION: {
    key: "BLUE_CUSO4_SOLUTION",
    label: "Dung dịch xanh lam CuSO4",
    badgeText: "Dung dịch xanh lam",
    textDescription: "Dung dịch copper(II) sulfate trong suốt có màu xanh lam đặc trưng của ion Cu2+.",
    liquidColor: "rgba(56, 189, 248, 0.72)",
    liquidLevel: 0.5,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  PINK_PHENOLPHTHALEIN: {
    key: "PINK_PHENOLPHTHALEIN",
    label: "Dung dịch hóa hồng (môi trường kiềm)",
    badgeText: "Đổi màu hồng (Base)",
    textDescription: "Phenolphthalein chuyển màu hồng cánh sen do dung dịch có tính base (OH-).",
    liquidColor: "rgba(244, 114, 182, 0.72)",
    liquidLevel: 0.5,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  GREEN_FECL2_SOLUTION: {
    key: "GREEN_FECL2_SOLUTION",
    label: "Dung dịch xanh lục nhạt FeCl2",
    badgeText: "Dung dịch lục nhạt",
    textDescription: "Dung dịch iron(II) chloride có màu xanh lục nhạt đặc trưng của ion Fe2+.",
    liquidColor: "rgba(134, 239, 172, 0.65)",
    liquidLevel: 0.5,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  YELLOW_BROWN_FECL3: {
    key: "YELLOW_BROWN_FECL3",
    label: "Dung dịch vàng nâu FeCl3",
    badgeText: "Dung dịch vàng nâu",
    textDescription: "Dung dịch iron(III) chloride có màu vàng nâu đặc trưng của ion Fe3+.",
    liquidColor: "rgba(217, 119, 6, 0.65)",
    liquidLevel: 0.5,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  GAS_BUBBLES_H2: {
    key: "GAS_BUBBLES_H2",
    label: "Sủi bọt khí không màu H2 ↑",
    badgeText: "Sủi bọt khí H2 ↑",
    textDescription: "Trên bề mặt kim loại zinc xuất hiện nhiều bọt khí không màu hydrogen bay lên mạnh, kim loại tan dần.",
    liquidColor: "rgba(186, 230, 253, 0.52)",
    liquidLevel: 0.52,
    gasEffect: "bubbles_clear",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "zinc",
  },
  GAS_BUBBLES_CO2: {
    key: "GAS_BUBBLES_CO2",
    label: "Sủi bọt khí không màu CO2 ↑",
    badgeText: "Sủi bọt khí CO2 ↑",
    textDescription: "Sủi bọt khí carbon dioxide không màu mạnh từ phản ứng muối carbonate với acid.",
    liquidColor: "rgba(226, 232, 240, 0.62)",
    liquidLevel: 0.52,
    gasEffect: "bubbles_clear",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  YELLOW_GREEN_CL2_GAS: {
    key: "YELLOW_GREEN_CL2_GAS",
    label: "Khí màu vàng lục Cl2 ↑ (trong tủ hút)",
    badgeText: "Khí vàng lục Cl2 ↑ (Độc)",
    textDescription: "Khí chlorine màu vàng lục thoát ra trong bình khép kín đặt trong tủ hút phòng thí nghiệm.",
    liquidColor: "rgba(163, 230, 53, 0.35)",
    liquidLevel: 0.32,
    gasEffect: "gas_yellow_green",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "none",
  },
  WHITE_PRECIPITATE_BASO4: {
    key: "WHITE_PRECIPITATE_BASO4",
    label: "Kết tủa trắng BaSO4 ↓",
    badgeText: "Kết tủa trắng ↓",
    textDescription: "Xuất hiện kết tủa trắng mịn barium sulfate không tan trong nước và acid, lắng xuống đáy bình.",
    liquidColor: "rgba(226, 232, 240, 0.5)",
    liquidLevel: 0.52,
    gasEffect: "none",
    precipitateEffect: "white",
    flameEffect: "none",
    solidPiece: "none",
  },
  WHITE_PRECIPITATE_AGCL: {
    key: "WHITE_PRECIPITATE_AGCL",
    label: "Kết tủa trắng AgCl ↓",
    badgeText: "Kết tủa trắng ↓",
    textDescription: "Xuất hiện kết tủa trắng silver chloride khi nhỏ dung dịch AgNO3 vào dung dịch chứa ion Cl-.",
    liquidColor: "rgba(226, 232, 240, 0.5)",
    liquidLevel: 0.52,
    gasEffect: "none",
    precipitateEffect: "white",
    flameEffect: "none",
    solidPiece: "none",
  },
  BLUE_PRECIPITATE_CUOH2: {
    key: "BLUE_PRECIPITATE_CUOH2",
    label: "Kết tủa xanh lam Cu(OH)2 ↓",
    badgeText: "Kết tủa xanh lam ↓",
    textDescription: "Xuất hiện kết tủa dạng keo màu xanh lam copper(II) hydroxide lắng dần xuống đáy ống nghiệm.",
    liquidColor: "rgba(147, 197, 253, 0.42)",
    liquidLevel: 0.55,
    gasEffect: "none",
    precipitateEffect: "blue",
    flameEffect: "none",
    solidPiece: "none",
  },
  REDDISH_BROWN_PRECIPITATE_FEOH3: {
    key: "REDDISH_BROWN_PRECIPITATE_FEOH3",
    label: "Kết tủa nâu đỏ Fe(OH)3 ↓",
    badgeText: "Kết tủa nâu đỏ ↓",
    textDescription: "Xuất hiện kết tủa màu nâu đỏ iron(III) hydroxide không tan lắng xuống đáy bình.",
    liquidColor: "rgba(253, 186, 116, 0.38)",
    liquidLevel: 0.54,
    gasEffect: "none",
    precipitateEffect: "reddish_brown",
    flameEffect: "none",
    solidPiece: "none",
  },
  BRIGHT_WHITE_FLAME_MG: {
    key: "BRIGHT_WHITE_FLAME_MG",
    label: "Magnesium cháy sáng chói tạo bột trắng MgO",
    badgeText: "Ngọn lửa sáng chói",
    textDescription: "Dải magnesium cháy sáng chói trong khí oxygen, để lại chất rắn dạng bột trắng magnesium oxide.",
    liquidColor: null,
    liquidLevel: 0,
    gasEffect: "none",
    precipitateEffect: "white",
    flameEffect: "bright_white",
    solidPiece: "none",
  },
  BROWN_SMOKE_FECL3: {
    key: "BROWN_SMOKE_FECL3",
    label: "Khói màu nâu đỏ FeCl3",
    badgeText: "Khói nâu đỏ FeCl3",
    textDescription: "Iron cháy sáng trong bình khí chlorine tạo đám khói màu nâu đỏ iron(III) chloride.",
    liquidColor: null,
    liquidLevel: 0,
    gasEffect: "smoke_brown",
    precipitateEffect: "reddish_brown",
    flameEffect: "none",
    solidPiece: "none",
  },
  COPPER_DEPOSIT_ON_IRON: {
    key: "COPPER_DEPOSIT_ON_IRON",
    label: "Lớp kim loại đồng màu đỏ bám trên đinh sắt",
    badgeText: "Kim loại Cu bám ngoài Fe",
    textDescription: "Lớp kim loại copper màu đỏ nâu bám ngoài đinh sắt, màu xanh lam của dung dịch CuSO4 nhạt dần.",
    liquidColor: "rgba(125, 211, 252, 0.45)",
    liquidLevel: 0.52,
    gasEffect: "none",
    precipitateEffect: "none",
    flameEffect: "none",
    solidPiece: "iron_nail_copper",
  },
};

export function resolveVisualState(key: string): VisualStateDefinition | null {
  if (Object.prototype.hasOwnProperty.call(VISUAL_STATE_REGISTRY, key)) {
    return VISUAL_STATE_REGISTRY[key as VisualStateKey];
  }
  return null;
}

export const visualStateKeySchema = z.enum(VISUAL_STATE_KEYS);

export const experimentModeSchema = z.enum([
  "SIMULATION_2D",
  "YOUTUBE_REAL",
  "HYBRID",
]);

export const experimentStatusSchema = z.enum([
  "DRAFT",
  "IN_REVIEW",
  "PUBLISHED",
  "ARCHIVED",
]);

export const experimentMediaTypeSchema = z.enum([
  "YOUTUBE_EMBED",
  "ANIMATION_2D_JSON",
  "THUMBNAIL",
]);

export const experimentsListQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    gradeCode: z
      .enum(["GRADE_8", "GRADE_9", "GRADE_10", "GRADE_11", "GRADE_12"])
      .optional(),
    topicId: z.string().uuid().optional(),
    mode: experimentModeSchema.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type ExperimentsListQuery = z.infer<typeof experimentsListQuerySchema>;

export const recordExperimentViewSchema = z
  .object({
    lastStepOrder: z.coerce.number().int().min(0).max(100),
    watchSecondsDelta: z.coerce.number().int().min(0).max(3600).default(0),
  })
  .strict();

export type RecordExperimentViewRequest = z.infer<
  typeof recordExperimentViewSchema
>;

// --- Admin CMS Experiment Schemas ---
export const adminExperimentsQuerySchema = paginationQuerySchema
  .extend({
    gradeId: z.string().uuid().optional(),
    topicId: z.string().uuid().optional(),
    mode: experimentModeSchema.optional(),
    status: experimentStatusSchema.optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export type AdminExperimentsQuery = z.infer<typeof adminExperimentsQuerySchema>;

export const adminCreateExperimentSchema = z
  .object({
    topicId: z.string().uuid(),
    gradeId: z.string().uuid(),
    slug: slugSchema,
    title: z.string().trim().min(3).max(250),
    description: z.string().trim().min(10).max(2000),
    chemicalEquation: z.string().trim().min(3).max(300),
    mode: experimentModeSchema.default("HYBRID"),
    safetyWarning: z.string().trim().max(1500).nullable().optional(),
    durationSeconds: z.coerce.number().int().min(10).max(7200).default(180),
  })
  .strict();

export type AdminCreateExperimentRequest = z.infer<
  typeof adminCreateExperimentSchema
>;

export const adminUpdateExperimentSchema = z
  .object({
    topicId: z.string().uuid().optional(),
    gradeId: z.string().uuid().optional(),
    title: z.string().trim().min(3).max(250).optional(),
    description: z.string().trim().min(10).max(2000).optional(),
    chemicalEquation: z.string().trim().min(3).max(300).optional(),
    mode: experimentModeSchema.optional(),
    safetyWarning: z.string().trim().max(1500).nullable().optional(),
    durationSeconds: z.coerce.number().int().min(10).max(7200).optional(),
  })
  .strict();

export type AdminUpdateExperimentRequest = z.infer<
  typeof adminUpdateExperimentSchema
>;

export const adminExperimentStepInputSchema = z
  .object({
    stepOrder: z.coerce.number().int().min(1).max(100),
    title: z.string().trim().min(2).max(200),
    instruction: z.string().trim().min(5).max(1500),
    phenomenonNote: z.string().trim().min(5).max(1500),
    visualStateKey: visualStateKeySchema,
    quickQuestionJson: quickCheckQuestionJsonSchema.nullable().optional(),
  })
  .strict();

export const adminReplaceExperimentStepsSchema = z
  .object({
    steps: z
      .array(adminExperimentStepInputSchema)
      .max(30)
      .refine(
        (items) =>
          new Set(items.map((item) => item.stepOrder)).size === items.length,
        "Thứ tự stepOrder không được trùng lặp",
      ),
  })
  .strict();

export type AdminReplaceExperimentStepsRequest = z.infer<
  typeof adminReplaceExperimentStepsSchema
>;

export const adminCreateExperimentMediaSchema = z
  .object({
    mediaType: experimentMediaTypeSchema,
    title: z.string().trim().min(3).max(250),
    url: safeHttpsUrlSchema,
    channelName: z.string().trim().max(150).nullable().optional(),
    durationSeconds: z.coerce.number().int().min(1).max(36000).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.mediaType === "YOUTUBE_EMBED" &&
      !extractYouTubeVideoId(data.url)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["url"],
        message:
          "Đường dẫn YouTube không hợp lệ (chỉ chấp nhận URL YouTube trích xuất được video ID 11 ký tự)",
      });
    }
  });

export type AdminCreateExperimentMediaRequest = z.infer<
  typeof adminCreateExperimentMediaSchema
>;

export const adminUpdateExperimentStatusSchema = z
  .object({
    status: experimentStatusSchema,
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export type AdminUpdateExperimentStatusRequest = z.infer<
  typeof adminUpdateExperimentStatusSchema
>;

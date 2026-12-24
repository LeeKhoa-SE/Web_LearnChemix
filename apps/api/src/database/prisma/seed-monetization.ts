import {
  AccessTier,
  LessonResourceType,
  PrismaClient,
  ResourceAudience,
  SubscriptionPlanCode,
} from "@prisma/client";

/**
 * Seed bảng giá gói chính thức theo QD-21 (giảm 10% khi đăng ký năm):
 * - FREE: 0đ
 * - STUDENT_PREMIUM: 49.000đ/tháng · 529.200đ/năm (49.000 × 12 × 0.9)
 * - TEACHER_PRO: 79.000đ/tháng · 853.200đ/năm (79.000 × 12 × 0.9)
 */
const OFFICIAL_PLANS = [
  {
    code: SubscriptionPlanCode.FREE,
    name: "Miễn phí",
    priceMonthlyVnd: 0,
    priceYearlyVnd: 0,
    canDownloadAdvancedDocs: false,
    canUseHighDifficultyQuiz: false,
    adFree: false,
    maxRandomQuizzesPerWeek: 3,
    maxQuestionsPerRandomQuiz: 20,
    maxCustomQuizzesTotal: 5,
    maxQuestionsPerCustomQuiz: 20,
    dailyAiRequestsLimit: 15,
    maxTeacherClasses: 2,
    isActive: true,
  },
  {
    code: SubscriptionPlanCode.STUDENT_PREMIUM,
    name: "Học sinh Premium",
    priceMonthlyVnd: 49000,
    priceYearlyVnd: 529200,
    canDownloadAdvancedDocs: true,
    canUseHighDifficultyQuiz: true,
    adFree: true,
    maxRandomQuizzesPerWeek: -1,
    maxQuestionsPerRandomQuiz: -1,
    maxCustomQuizzesTotal: -1,
    maxQuestionsPerCustomQuiz: 50,
    dailyAiRequestsLimit: 60,
    maxTeacherClasses: 2,
    isActive: true,
  },
  {
    code: SubscriptionPlanCode.TEACHER_PRO,
    name: "Giáo viên Pro",
    priceMonthlyVnd: 79000,
    priceYearlyVnd: 853200,
    canDownloadAdvancedDocs: true,
    canUseHighDifficultyQuiz: true,
    adFree: true,
    maxRandomQuizzesPerWeek: -1,
    maxQuestionsPerRandomQuiz: -1,
    maxCustomQuizzesTotal: -1,
    maxQuestionsPerCustomQuiz: 50,
    dailyAiRequestsLimit: 80,
    maxTeacherClasses: 20,
    isActive: true,
  },
] as const;

export async function seedSubscriptionPlans(
  prisma: PrismaClient,
): Promise<number> {
  for (const plan of OFFICIAL_PLANS) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        priceMonthlyVnd: plan.priceMonthlyVnd,
        priceYearlyVnd: plan.priceYearlyVnd,
        canDownloadAdvancedDocs: plan.canDownloadAdvancedDocs,
        canUseHighDifficultyQuiz: plan.canUseHighDifficultyQuiz,
        adFree: plan.adFree,
        maxRandomQuizzesPerWeek: plan.maxRandomQuizzesPerWeek,
        maxQuestionsPerRandomQuiz: plan.maxQuestionsPerRandomQuiz,
        maxCustomQuizzesTotal: plan.maxCustomQuizzesTotal,
        maxQuestionsPerCustomQuiz: plan.maxQuestionsPerCustomQuiz,
        dailyAiRequestsLimit: plan.dailyAiRequestsLimit,
        maxTeacherClasses: plan.maxTeacherClasses,
        isActive: plan.isActive,
      },
      create: plan,
    });
  }

  // Bảo đảm có 2 tài liệu mẫu PREMIUM (ALL & TEACHER_ONLY) cho W36 và W39 (idempotent theo storageKey)
  const demoLesson8 = await prisma.lesson.findUnique({
    where: { slug: "demo-bao-toan-khoi-luong-va-mol-khi-lop-8" },
    select: { id: true },
  });

  if (demoLesson8) {
    const premiumDemoResources = [
      {
        storageKey: "demo/lop-8-bai-tap-nang-cao-premium.pdf",
        title: "[DEMO] Sổ tay bài tập nâng cao Bảo toàn khối lượng & Mol khí (Premium)",
        resourceType: LessonResourceType.PDF_DOCUMENT,
        accessTier: AccessTier.PREMIUM,
        audience: ResourceAudience.ALL,
        fileSizeBytes: 5420,
        pageCount: 6,
        sortOrder: 4,
      },
      {
        storageKey: "demo/lop-8-bo-de-kiem-tra-giao-vien-pro.pdf",
        title: "[DEMO] Bộ đề kiểm tra 15 phút & Rubrics chấm điểm (Giáo viên Pro)",
        resourceType: LessonResourceType.LESSON_PLAN,
        accessTier: AccessTier.PREMIUM,
        audience: ResourceAudience.TEACHER_ONLY,
        fileSizeBytes: 6890,
        pageCount: 8,
        sortOrder: 5,
      },
    ];

    for (const item of premiumDemoResources) {
      const exists = await prisma.lessonResource.findFirst({
        where: {
          lessonId: demoLesson8.id,
          storageKey: item.storageKey,
        },
        select: { id: true },
      });
      if (!exists) {
        await prisma.lessonResource.create({
          data: {
            lessonId: demoLesson8.id,
            ...item,
          },
        });
      }
    }
  }

  return prisma.subscriptionPlan.count();
}

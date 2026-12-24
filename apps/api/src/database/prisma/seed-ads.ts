import {
  AdCampaignStatus,
  AdRevenueType,
  AdSlotCode,
  PrismaClient,
} from "@prisma/client";

const OFFICIAL_AD_PLACEMENTS = [
  {
    slotCode: AdSlotCode.LESSON_LIBRARY_BOTTOM,
    name: "Cuối Thư viện Bài học (W02)",
    description:
      "Vị trí tài trợ giáo dục ở cuối danh sách bài học; khóa cứng bên trong chi tiết & đọc bài (QD-23).",
    isEnabled: true,
    blockedInActiveStudy: true,
  },
  {
    slotCode: AdSlotCode.EXPERIMENT_LIBRARY_BOTTOM,
    name: "Cuối Thư viện Thí nghiệm 2D (W04)",
    description:
      "Vị trí tài trợ học liệu phòng lab ở cuối thư viện thí nghiệm; khóa cứng trong mô phỏng chi tiết (QD-23).",
    isEnabled: true,
    blockedInActiveStudy: true,
  },
  {
    slotCode: AdSlotCode.GAME_HUB_BOTTOM,
    name: "Cuối Sảnh Trò chơi Mô phỏng (W28)",
    description:
      "Vị trí tài trợ học cụ STEM ở sảnh chọn màn; tắt hoàn toàn khi đang chơi game hoặc làm Quiz (QD-23).",
    isEnabled: true,
    blockedInActiveStudy: true,
  },
] as const;

export async function seedAdsAndPlacements(
  prisma: PrismaClient,
): Promise<number> {
  const placementByCode = new Map<AdSlotCode, string>();

  for (const slot of OFFICIAL_AD_PLACEMENTS) {
    const saved = await prisma.adPlacement.upsert({
      where: { slotCode: slot.slotCode },
      update: {
        name: slot.name,
        description: slot.description,
        blockedInActiveStudy: true,
      },
      create: slot,
      select: { id: true, slotCode: true },
    });
    placementByCode.set(saved.slotCode, saved.id);
  }

  const demoCampaigns = [
    {
      slotCode: AdSlotCode.LESSON_LIBRARY_BOTTOM,
      sponsorName: "Tài trợ học liệu GDPT 2018 [DEMO]",
      bannerTitle: "Sổ tay Bảng tuần hoàn & Danh pháp Hóa học tiếng Anh lớp 8–12",
      bannerSubtitle:
        "Tài liệu tham khảo giáo dục đã kiểm duyệt lứa tuổi — không quảng cáo cá nhân hóa.",
      targetUrl: "https://learnchemix.edu.vn/pricing",
      cpmVnd: 18000,
    },
    {
      slotCode: AdSlotCode.EXPERIMENT_LIBRARY_BOTTOM,
      sponsorName: "Tài trợ học liệu phòng lab [DEMO]",
      bannerTitle: "Bộ kính bảo hộ và mô hình phân tử học tập chuẩn trường học",
      bannerSubtitle:
        "Nội dung tài trợ giáo dục an toàn lứa tuổi — tuyệt đối không hiển thị khi đang thực hành thí nghiệm.",
      targetUrl: "https://learnchemix.edu.vn/pricing",
      cpmVnd: 20000,
    },
    {
      slotCode: AdSlotCode.GAME_HUB_BOTTOM,
      sponsorName: "Tài trợ học cụ STEM an toàn [DEMO]",
      bannerTitle: "Bộ mô hình lắp ghép phân tử hữu cơ & vô cơ chuẩn trường học",
      bannerSubtitle:
        "Nội dung tài trợ an toàn lứa tuổi — tự động tắt hoàn toàn với gói Học sinh Premium & Giáo viên Pro.",
      targetUrl: "https://learnchemix.edu.vn/pricing",
      cpmVnd: 22000,
    },
  ] as const;

  for (const camp of demoCampaigns) {
    const placementId = placementByCode.get(camp.slotCode)!;
    const exists = await prisma.adCampaign.findFirst({
      where: { placementId, sponsorName: camp.sponsorName },
      select: { id: true },
    });
    if (!exists) {
      await prisma.adCampaign.create({
        data: {
          placementId,
          sponsorName: camp.sponsorName,
          revenueType: AdRevenueType.CONTENT_SPONSORSHIP,
          bannerTitle: camp.bannerTitle,
          bannerSubtitle: camp.bannerSubtitle,
          targetUrl: camp.targetUrl,
          startDate: new Date("2026-01-01T00:00:00.000Z"),
          endDate: new Date("2027-12-31T00:00:00.000Z"),
          cpmVnd: camp.cpmVnd,
          status: AdCampaignStatus.ACTIVE,
        },
      });
    }
  }

  return prisma.adPlacement.count();
}

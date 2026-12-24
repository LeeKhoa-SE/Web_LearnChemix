import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PricingView } from "./pricing-view";

vi.mock("@/lib/auth/supabase-browser", () => ({
  isSupabaseConfigured: () => false,
  getBrowserSupabaseClient: vi.fn(),
}));

vi.mock("@/lib/api-client/monetization", () => ({
  fetchSubscriptionPlans: vi.fn(),
  fetchMyMonetization: vi.fn(),
  createCheckoutSession: vi.fn(),
}));

vi.mock("@/lib/api-client/auth", () => ({
  fetchCurrentUser: vi.fn(),
  fetchPaymentEligibility: vi.fn(),
}));

import { fetchSubscriptionPlans } from "@/lib/api-client/monetization";

describe("Monetization UI (W35 /pricing)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hiển thị đúng bảng giá QD-21 từ DB và chuyển đổi Tháng / Năm tiết kiệm 10%", async () => {
    vi.mocked(fetchSubscriptionPlans).mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: "p1",
          code: "FREE",
          name: "Miễn phí",
          priceMonthlyVnd: 0,
          priceYearlyVnd: 0,
          yearlyDiscountPercent: 0,
          canDownloadAdvancedDocs: false,
          canUseHighDifficultyQuiz: false,
          adFree: false,
          maxRandomQuizzesPerWeek: 3,
          maxQuestionsPerRandomQuiz: 20,
          maxCustomQuizzesTotal: 5,
          maxQuestionsPerCustomQuiz: 20,
          dailyAiRequestsLimit: 15,
          maxTeacherClasses: 2,
        },
        {
          id: "p2",
          code: "STUDENT_PREMIUM",
          name: "Học sinh Premium",
          priceMonthlyVnd: 49000,
          priceYearlyVnd: 529200,
          yearlyDiscountPercent: 10,
          canDownloadAdvancedDocs: true,
          canUseHighDifficultyQuiz: true,
          adFree: true,
          maxRandomQuizzesPerWeek: -1,
          maxQuestionsPerRandomQuiz: -1,
          maxCustomQuizzesTotal: -1,
          maxQuestionsPerCustomQuiz: 50,
          dailyAiRequestsLimit: 60,
          maxTeacherClasses: 2,
        },
        {
          id: "p3",
          code: "TEACHER_PRO",
          name: "Giáo viên Pro",
          priceMonthlyVnd: 79000,
          priceYearlyVnd: 853200,
          yearlyDiscountPercent: 10,
          canDownloadAdvancedDocs: true,
          canUseHighDifficultyQuiz: true,
          adFree: true,
          maxRandomQuizzesPerWeek: -1,
          maxQuestionsPerRandomQuiz: -1,
          maxCustomQuizzesTotal: -1,
          maxQuestionsPerCustomQuiz: 50,
          dailyAiRequestsLimit: 80,
          maxTeacherClasses: 20,
        },
      ],
      meta: {},
    });

    render(<PricingView />);

    await waitFor(() => {
      expect(screen.getByText("Học sinh Premium")).toBeInTheDocument();
    });

    expect(screen.getByText("49.000 đ")).toBeInTheDocument();
    expect(screen.getByText("79.000 đ")).toBeInTheDocument();
    expect(screen.getByText(/Tiết kiệm 10%/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Theo năm/i }));

    expect(screen.getByText("529.200 đ")).toBeInTheDocument();
    expect(screen.getByText("853.200 đ")).toBeInTheDocument();
  });
});

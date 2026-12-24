"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  CreditCard,
  ExternalLink,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  BillingCycle,
  CheckoutSessionDto,
  CurrentUserDto,
  MyMonetizationSummaryDto,
  ParentalConsentEligibilityDto,
  PaymentProvider,
  SubscriptionPlanDto,
} from "@learnchemix/api-contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingState,
} from "@learnchemix/ui";
import {
  fetchCurrentUser,
  fetchPaymentEligibility,
} from "@/lib/api-client/auth";
import {
  createCheckoutSession,
  fetchMyMonetization,
  fetchSubscriptionPlans,
} from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

function formatVnd(amount: number): string {
  return `${amount.toLocaleString("vi-VN")} đ`;
}

function formatLimit(limit: number, suffix: string): string {
  return limit === -1 ? `Không giới hạn ${suffix}` : `${limit} ${suffix}`;
}

export function PricingView() {
  const [plans, setPlans] = React.useState<SubscriptionPlanDto[]>([]);
  const [billingCycle, setBillingCycle] =
    React.useState<BillingCycle>("MONTHLY");
  const [provider, setProvider] = React.useState<PaymentProvider>("VNPAY");

  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<CurrentUserDto | null>(null);
  const [mySummary, setMySummary] =
    React.useState<MyMonetizationSummaryDto | null>(null);
  const [eligibility, setEligibility] =
    React.useState<ParentalConsentEligibilityDto | null>(null);

  const [state, setState] = React.useState<"loading" | "error" | "ready">(
    "loading",
  );
  const [errorMessage, setErrorMessage] = React.useState("");
  const [checkoutBusyPlan, setCheckoutBusyPlan] = React.useState<string | null>(
    null,
  );
  const [checkoutError, setCheckoutError] = React.useState<string | null>(null);
  const [checkoutSession, setCheckoutSession] =
    React.useState<CheckoutSessionDto | null>(null);

  const load = React.useCallback(async () => {
    setState("loading");
    setErrorMessage("");
    const plansRes = await fetchSubscriptionPlans();
    if (!plansRes.ok) {
      setErrorMessage(plansRes.message);
      setState("error");
      return;
    }
    setPlans(plansRes.data);

    if (isSupabaseConfigured()) {
      const supabase = getBrowserSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? null;
      setAccessToken(token);
      if (token) {
        const [meRes, sumRes, eligRes] = await Promise.all([
          fetchCurrentUser(token),
          fetchMyMonetization(token),
          fetchPaymentEligibility(token),
        ]);
        if (meRes.ok) setUser(meRes.data);
        if (sumRes.ok) setMySummary(sumRes.data);
        if (eligRes.ok) setEligibility(eligRes.data);
      }
    }

    setState("ready");
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const isVerifiedTeacher = Boolean(
    user?.roles.includes("TEACHER") &&
      user.teacherProfile?.verificationStatus === "VERIFIED",
  );
  const blockedByMinorConsent = Boolean(
    eligibility && !eligibility.eligible,
  );

  const handleCheckout = async (
    planCode: "STUDENT_PREMIUM" | "TEACHER_PRO",
  ) => {
    if (!accessToken) return;
    setCheckoutBusyPlan(planCode);
    setCheckoutError(null);
    setCheckoutSession(null);

    const res = await createCheckoutSession(accessToken, {
      planCode,
      billingCycle,
      provider,
    });
    setCheckoutBusyPlan(null);

    if (!res.ok) {
      setCheckoutError(res.message);
      return;
    }

    setCheckoutSession(res.data);
  };

  if (state === "loading") {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <LoadingState title="Đang tải bảng giá các gói học tập LearnChemix..." />
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState
          title="Không thể tải bảng giá dịch vụ"
          description={errorMessage}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  return (
    <div className="pb-14">
      {/* Hero W35 nền tím #5148C9 chuẩn Figma 120:3189 (giữ đúng mức giảm 10%/năm theo QD-21) */}
      <section className="bg-[var(--brand-periwinkle)] px-4 py-12 text-center text-white sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl space-y-3">
          <span className="inline-flex items-center rounded-full bg-[var(--tint-butter)] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-ink)]">
            Gói học tập minh bạch · Gia hạn thủ công · Không tự động trừ tiền
          </span>
          <h1 className="font-[family-name:var(--font-heading)] text-3xl font-extrabold tracking-tight sm:text-4xl">
            Nâng cấp Premium — Học sâu hơn, luyện đề không giới hạn
          </h1>
          <p className="mx-auto max-w-2xl text-sm leading-relaxed text-white/85 sm:text-base">
            Học lý thuyết &amp; thí nghiệm cơ bản luôn miễn phí. Nâng cấp khi
            cần tải tài liệu chuyên sâu, tạo Quiz không giới hạn và công cụ cho
            Giáo viên.
          </p>

          <div
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/15 p-1.5"
            role="group"
            aria-label="Chọn chu kỳ thanh toán"
          >
            <button
              type="button"
              onClick={() => setBillingCycle("MONTHLY")}
              className={`min-h-[44px] cursor-pointer rounded-full px-5 py-2 text-sm font-bold transition-colors ${
                billingCycle === "MONTHLY"
                  ? "bg-white text-[var(--brand-periwinkle)] shadow-xs"
                  : "text-white/90 hover:bg-white/10"
              }`}
            >
              Theo tháng
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("YEARLY")}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition-colors ${
                billingCycle === "YEARLY"
                  ? "bg-[var(--tint-butter)] text-[var(--text-ink)] shadow-xs"
                  : "bg-[var(--tint-butter)]/85 text-[var(--text-ink)] hover:bg-[var(--tint-butter)]"
              }`}
            >
              <span>Theo năm</span>
              <span className="text-xs font-extrabold">(Tiết kiệm 10%)</span>
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] space-y-8 px-4 pt-8 sm:px-6 lg:px-8">

      {mySummary?.activeSubscription ? (
        <Alert
          variant="success"
          title={`Bạn đang sử dụng gói ${mySummary.activeSubscription.planName}`}
        >
          Hiệu lực đến{" "}
          <strong>
            {new Date(mySummary.activeSubscription.expiresAt).toLocaleDateString(
              "vi-VN",
            )}
          </strong>{" "}
          (gia hạn thủ công). Nếu bạn mua thêm gói, thời hạn mới sẽ được cộng nối
          tiếp vào mốc hết hạn hiện tại.
        </Alert>
      ) : null}

      {blockedByMinorConsent ? (
        <Alert
          variant="warning"
          title="Cần xác nhận của phụ huynh trước khi thanh toán (học sinh dưới 16 tuổi)"
        >
          <p>
            {eligibility?.reason ??
              "Theo chính sách bảo vệ học sinh dưới 16 tuổi, tài khoản cần có email phụ huynh xác nhận đồng ý trước khi tạo giao dịch nâng cấp."}
          </p>
          <div className="mt-3">
            <Link
              href="/account"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-xs font-bold text-white"
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Gửi yêu cầu xác nhận phụ huynh tại Tài khoản →
            </Link>
          </div>
        </Alert>
      ) : null}

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[var(--text-ink)]">
              Chọn phương thức thanh toán (Chế độ Sandbox thử nghiệm)
            </p>
            <p className="text-xs text-[var(--text-soft)]">
              Thanh toán an toàn qua cổng VNPay, Ví MoMo hoặc chuyển khoản VietQR
              đối soát theo mã giao dịch.
            </p>
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Chọn cổng thanh toán"
          >
            {(
              [
                { id: "VNPAY", label: "VNPay Sandbox" },
                { id: "MOMO", label: "MoMo Sandbox" },
                { id: "BANK_QR", label: "VietQR Chuyển khoản" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setProvider(opt.id)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                  provider === opt.id
                    ? "border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-ink)]"
                }`}
              >
                {opt.id === "BANK_QR" ? (
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                )}
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {checkoutError ? (
        <Alert variant="danger" title="Không thể tạo phiên thanh toán">
          {checkoutError}
        </Alert>
      ) : null}

      {checkoutSession ? (
        <Card className="border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)]/25">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <Sparkles
                  className="h-5 w-5 text-[var(--brand-periwinkle)]"
                  aria-hidden="true"
                />
                Phiên thanh toán đã sẵn sàng (Sandbox)
              </CardTitle>
              <Badge variant="sun">Chờ thanh toán · {checkoutSession.provider}</Badge>
            </div>
            <CardDescription>
              Mã giao dịch đối soát:{" "}
              <code className="font-mono font-bold text-[var(--text-ink)]">
                {checkoutSession.providerTxnRef}
              </code>{" "}
              · Số tiền:{" "}
              <strong className="text-[var(--text-ink)]">
                {formatVnd(checkoutSession.amountVnd)}
              </strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {checkoutSession.bankQrInfo ? (
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-soft)]">
                    Ngân hàng (BIN) / Số tài khoản
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-[var(--text-ink)]">
                    {checkoutSession.bankQrInfo.bankBin} ·{" "}
                    {checkoutSession.bankQrInfo.accountNo}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--text-soft)]">
                    Chủ tài khoản
                  </p>
                  <p className="mt-1 text-sm font-bold text-[var(--text-ink)]">
                    {checkoutSession.bankQrInfo.accountName}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--text-soft)]">
                    Nội dung chuyển khoản chính xác
                  </p>
                  <p className="mt-1 font-mono text-sm font-extrabold text-[var(--brand-periwinkle)]">
                    {checkoutSession.bankQrInfo.transferContent}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[var(--text-soft)]">
                    Ghi chú
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-soft)]">
                    {checkoutSession.bankQrInfo.note}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              {checkoutSession.paymentUrl ? (
                <a
                  href={checkoutSession.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white hover:opacity-95"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Mở cổng thanh toán {checkoutSession.provider} Sandbox
                </a>
              ) : null}
              <Link
                href={`/pricing/return?txnRef=${encodeURIComponent(
                  checkoutSession.providerTxnRef,
                )}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-bold text-[var(--text-ink)]"
              >
                Kiểm tra trạng thái giao dịch →
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrentPlan = mySummary?.effectivePlan.code === plan.code;
          const isHighlighted = plan.code === "STUDENT_PREMIUM";
          const displayPrice =
            billingCycle === "YEARLY"
              ? plan.priceYearlyVnd
              : plan.priceMonthlyVnd;
          const cycleLabel = billingCycle === "YEARLY" ? "/ năm" : "/ tháng";

          const features = [
            formatLimit(plan.maxRandomQuizzesPerWeek, "lượt Quiz ngẫu nhiên / tuần"),
            formatLimit(plan.maxQuestionsPerRandomQuiz, "câu / bộ Quiz ngẫu nhiên"),
            formatLimit(plan.maxCustomQuizzesTotal, "bộ Quiz tự soạn"),
            `Tối đa ${plan.maxQuestionsPerCustomQuiz} câu / bộ Quiz tự soạn`,
            `${plan.dailyAiRequestsLimit} lượt hỏi Trợ lý Hóa học AI / ngày`,
            plan.canUseHighDifficultyQuiz
              ? "Mở khóa câu hỏi Vận dụng cao (HIGH_APPLICATION)"
              : "Mức độ Nhận biết, Thông hiểu & Vận dụng",
            plan.canDownloadAdvancedDocs
              ? "Tải tài liệu PDF nâng cao & bộ bài tập mở rộng"
              : "Tải toàn bộ tài liệu miễn phí",
            plan.adFree
              ? "Ẩn hoàn toàn biểu ngữ tài trợ trên toàn nền tảng"
              : "Hiển thị tối đa 3 vị trí tài trợ giáo dục ngoài bài học",
            ...(plan.code === "TEACHER_PRO"
              ? [
                  `Quản lý tối đa ${plan.maxTeacherClasses} lớp học & xuất bảng điểm Excel`,
                  "Mở khóa kho Giáo án & Đề kiểm tra dành riêng Giáo viên Pro",
                ]
              : []),
          ];

          const isTeacherPlanBlocked =
            plan.code === "TEACHER_PRO" && accessToken !== null && !isVerifiedTeacher;

          return (
            <Card
              key={plan.id}
              className={
                isHighlighted
                  ? "relative flex flex-col border-2 border-[var(--brand-periwinkle)] shadow-[var(--shadow-card)]"
                  : "flex flex-col"
              }
            >
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{plan.name}</CardTitle>
                  {isCurrentPlan ? (
                    <Badge variant="mint">Gói hiện tại</Badge>
                  ) : isHighlighted ? (
                    <Badge variant="periwinkle">Phổ biến</Badge>
                  ) : null}
                </div>
                <CardDescription>
                  {plan.code === "FREE"
                    ? "Học lý thuyết, thí nghiệm 2D và làm quen hệ thống miễn phí."
                    : plan.code === "STUDENT_PREMIUM"
                      ? "Tối ưu luyện đề THCS–THPT, mở rộng Trợ lý AI và tắt quảng cáo."
                      : "Dành riêng cho Giáo viên đã xác minh quản lý nhiều lớp học."}
                </CardDescription>

                <div className="pt-4">
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={
                        isHighlighted
                          ? "font-[family-name:var(--font-heading)] text-3xl font-extrabold text-[var(--brand-periwinkle)]"
                          : "font-[family-name:var(--font-heading)] text-3xl font-extrabold text-[var(--text-ink)]"
                      }
                    >
                      {formatVnd(displayPrice)}
                    </span>
                    {displayPrice > 0 ? (
                      <span className="text-sm font-semibold text-[var(--text-soft)]">
                        {cycleLabel}
                      </span>
                    ) : null}
                  </div>
                  {displayPrice > 0 && billingCycle === "YEARLY" ? (
                    <p className="mt-1 text-xs font-semibold text-[var(--brand-mint-deep)]">
                      Đã giảm {plan.yearlyDiscountPercent}% so với đóng từng tháng (
                      {formatVnd(plan.priceMonthlyVnd * 12)}/năm)
                    </p>
                  ) : null}
                </div>
              </CardHeader>

              <CardContent className="flex-1">
                <ul className="space-y-2.5 text-sm text-[var(--text-ink)]">
                  {features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-mint-deep)]"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>

              <CardFooter className="flex flex-col gap-2">
                {plan.code === "FREE" ? (
                  <Link
                    href={accessToken ? "/dashboard" : "/register"}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm font-bold text-[var(--text-ink)]"
                  >
                    {accessToken ? "Về bảng điều khiển" : "Bắt đầu miễn phí"}
                  </Link>
                ) : !accessToken ? (
                  <Link
                    href="/login"
                    className={
                      isHighlighted
                        ? "inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-coral)] px-4 py-2.5 text-sm font-extrabold text-white hover:opacity-95"
                        : "inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2.5 text-sm font-bold text-white hover:opacity-95"
                    }
                  >
                    Đăng nhập để nâng cấp
                  </Link>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant={isHighlighted ? "coral" : "primary"}
                      className="w-full"
                      disabled={
                        checkoutBusyPlan !== null ||
                        blockedByMinorConsent ||
                        isTeacherPlanBlocked
                      }
                      onClick={() =>
                        void handleCheckout(
                          plan.code as "STUDENT_PREMIUM" | "TEACHER_PRO",
                        )
                      }
                    >
                      {checkoutBusyPlan === plan.code
                        ? "Đang khởi tạo thanh toán..."
                        : `Chọn ${plan.name} (${formatVnd(displayPrice)})`}
                    </Button>
                    {isTeacherPlanBlocked ? (
                      <p className="text-center text-xs text-[var(--text-soft)]">
                        Chỉ dành cho Giáo viên đã xác minh (VERIFIED).{" "}
                        <Link
                          href="/account"
                          className="font-bold text-[var(--brand-periwinkle)] underline"
                        >
                          Xác minh tại Tài khoản
                        </Link>
                      </p>
                    ) : null}
                  </>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--brand-mint)]/35 bg-[var(--tint-mint)]/75 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-[#146C56]"
            aria-hidden="true"
          />
          <div className="space-y-1 text-xs leading-relaxed text-[var(--text-soft)]">
            <p className="text-sm font-bold text-[var(--text-ink)]">
              Thanh toán an toàn qua VNPay / MoMo / Chuyển khoản VietQR
            </p>
            <p>
              Không lưu số thẻ ngân hàng trên máy chủ LearnChemix · Không gia hạn
              tự động · Học sinh dưới 16 tuổi bắt buộc có sự đồng ý xác thực từ
              phụ huynh trước khi tạo giao dịch.
            </p>
          </div>
        </div>
        <Link
          href="/help"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
        >
          Cần hỗ trợ thanh toán?
        </Link>
      </div>
      </div>
    </div>
  );
}

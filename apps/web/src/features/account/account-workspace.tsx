"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  GraduationCap,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
import type {
  CurrentUserDto,
  GradeDto,
  MyMonetizationSummaryDto,
  ParentalConsentEligibilityDto,
  PaymentTransactionItemDto,
  TeacherOverviewDto,
} from "@learnchemix/api-contracts";
import {
  CURRENT_PARENTAL_POLICY_VERSION,
  DELETE_ACCOUNT_CONFIRMATION_PHRASE,
} from "@learnchemix/shared-validation";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
  Textarea,
} from "@learnchemix/ui";
import {
  exportMyUserData,
  fetchCurrentUser,
  fetchGrades,
  fetchPaymentEligibility,
  fetchTeacherOverview,
  requestMyAccountDeletion,
  requestParentalConsent,
  revokeParentalConsent,
  updateMyPreferences,
  updateMyProfile,
  upsertMyTeacherProfile,
} from "@/lib/api-client/auth";
import {
  fetchMyMonetization,
  fetchMyPaymentTransactions,
} from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import { clearPortalSummaryCache } from "@/lib/auth/use-browser-session";

const ROLE_LABELS: Record<string, string> = {
  STUDENT: "Học sinh",
  TEACHER: "Giáo viên",
  CONTENT_EDITOR: "Biên tập nội dung",
  SUPPORT_AGENT: "Hỗ trợ & Kiểm duyệt",
  ANALYST: "Phân tích dữ liệu",
  SUPER_ADMIN: "Quản trị tối cao",
};

export function AccountWorkspace() {
  const router = useRouter();
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [user, setUser] = React.useState<CurrentUserDto | null>(null);
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [eligibility, setEligibility] =
    React.useState<ParentalConsentEligibilityDto | null>(null);
  const [teacherOverview, setTeacherOverview] =
    React.useState<TeacherOverviewDto | null>(null);
  const [monetizationSummary, setMonetizationSummary] =
    React.useState<MyMonetizationSummaryDto | null>(null);
  const [recentTransactions, setRecentTransactions] = React.useState<
    PaymentTransactionItemDto[]
  >([]);

  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger" | "warning" | "info";
    text: string;
  } | null>(null);

  // Profile fields
  const [displayName, setDisplayName] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [weeklyGoalMinutes, setWeeklyGoalMinutes] = React.useState(90);
  const [showOnLeaderboard, setShowOnLeaderboard] = React.useState(true);

  // Parental consent
  const [guardianEmail, setGuardianEmail] = React.useState("");

  // Teacher profile
  const [schoolName, setSchoolName] = React.useState("");
  const [province, setProvince] = React.useState("");
  const [teachingGradeIds, setTeachingGradeIds] = React.useState<string[]>([]);

  // 2FA (Supabase TOTP MFA)
  const [mfaFactorId, setMfaFactorId] = React.useState<string | null>(null);
  const [mfaQrCode, setMfaQrCode] = React.useState<string | null>(null);
  const [mfaSecret, setMfaSecret] = React.useState<string | null>(null);
  const [mfaCode, setMfaCode] = React.useState("");
  const [busyAction, setBusyAction] = React.useState<string | null>(null);

  // Xuất & Xóa dữ liệu cá nhân (W15 — Lát 1.7)
  const [exportSummary, setExportSummary] = React.useState<string | null>(null);
  const [deletePhrase, setDeletePhrase] = React.useState("");
  const [deleteReason, setDeleteReason] = React.useState("");

  const loadAccount = React.useCallback(async () => {
    setState("loading");
    setErrorMessage(null);

    if (!isSupabaseConfigured()) {
      setState("unauthenticated");
      return;
    }

    try {
      const supabase = getBrowserSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? null;
      if (!token) {
        setState("unauthenticated");
        return;
      }

      setAccessToken(token);
      const [meRes, gradesRes, eligRes, monRes, txRes] = await Promise.all([
        fetchCurrentUser(token),
        fetchGrades(),
        fetchPaymentEligibility(token),
        fetchMyMonetization(token),
        fetchMyPaymentTransactions(token, 1, 5),
      ]);

      if (monRes.ok) {
        setMonetizationSummary(monRes.data);
      }
      if (txRes.ok) {
        setRecentTransactions(txRes.data);
      }

      if (!meRes.ok) {
        if (meRes.status === 401) {
          setState("unauthenticated");
          return;
        }
        setErrorMessage(meRes.message);
        setState("error");
        return;
      }

      const me = meRes.data;
      setUser(me);
      setDisplayName(me.displayName);
      setDateOfBirth(me.dateOfBirth ?? "");
      setGradeId(me.grade?.id ?? "");
      setWeeklyGoalMinutes(me.preferences?.weeklyGoalMinutes ?? 90);
      setShowOnLeaderboard(me.preferences?.showOnGlobalLeaderboard ?? true);
      if (me.teacherProfile) {
        setSchoolName(me.teacherProfile.schoolName);
        setProvince(me.teacherProfile.province);
        setTeachingGradeIds(me.teacherProfile.teachingGradeIds);
      }

      if (gradesRes.ok) {
        setGrades(gradesRes.data);
      }
      if (eligRes.ok) {
        setEligibility(eligRes.data);
      }

      if (
        me.roles.includes("TEACHER") &&
        me.teacherProfile?.verificationStatus === "VERIFIED"
      ) {
        const overviewRes = await fetchTeacherOverview(token);
        if (overviewRes.ok) {
          setTeacherOverview(overviewRes.data);
        }
      }

      const factorsRes = await supabase.auth.mfa.listFactors();
      const verifiedTotp = factorsRes.data?.totp?.find(
        (item) => item.status === "verified",
      );
      if (verifiedTotp) {
        setMfaFactorId(verifiedTotp.id);
      }

      setState("ready");
    } catch {
      setErrorMessage("Không thể tải thông tin tài khoản lúc này.");
      setState("error");
    }
  }, []);

  React.useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      return;
    }
    setBusyAction("profile");
    setNotice(null);

    const [profileRes, prefRes] = await Promise.all([
      updateMyProfile(accessToken, {
        displayName: displayName.trim(),
        ...(dateOfBirth ? { dateOfBirth } : {}),
        gradeId: gradeId || null,
      }),
      updateMyPreferences(accessToken, {
        weeklyGoalMinutes,
        showOnGlobalLeaderboard: showOnLeaderboard,
      }),
    ]);

    setBusyAction(null);
    if (!profileRes.ok) {
      setNotice({ variant: "danger", text: profileRes.message });
      return;
    }
    if (!prefRes.ok) {
      setNotice({ variant: "danger", text: prefRes.message });
      return;
    }

    setUser(profileRes.data);
    setNotice({ variant: "success", text: "Đã lưu hồ sơ và cài đặt học tập." });
    const eligRes = await fetchPaymentEligibility(accessToken);
    if (eligRes.ok) {
      setEligibility(eligRes.data);
    }
  };

  const handleRequestConsent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      return;
    }
    setBusyAction("consent-request");
    setNotice(null);

    const res = await requestParentalConsent(accessToken, {
      guardianEmail: guardianEmail.trim(),
      policyVersion: CURRENT_PARENTAL_POLICY_VERSION,
    });
    setBusyAction(null);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    setGuardianEmail("");
    setNotice({
      variant: "success",
      text: "Đã gửi email yêu cầu xác nhận đồng ý tới phụ huynh (liên kết có hiệu lực 72 giờ).",
    });
    await loadAccount();
  };

  const handleRevokeConsent = async () => {
    if (!accessToken) {
      return;
    }
    setBusyAction("consent-revoke");
    setNotice(null);

    const res = await revokeParentalConsent(accessToken);
    setBusyAction(null);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    setNotice({
      variant: "warning",
      text: "Đã rút lại đồng ý phụ huynh. Giao dịch mua mới hoặc gia hạn gói Premium đã bị chặn ngay lập tức.",
    });
    await loadAccount();
  };

  const handleSaveTeacherProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      return;
    }
    setBusyAction("teacher-profile");
    setNotice(null);

    const res = await upsertMyTeacherProfile(accessToken, {
      schoolName: schoolName.trim(),
      province: province.trim(),
      teachingGradeIds,
    });
    setBusyAction(null);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    setNotice({
      variant: "success",
      text: "Đã lưu hồ sơ Giáo viên. Trạng thái hiện tại: " + res.data.verificationStatus,
    });
    await loadAccount();
  };

  const handleStartMfaEnroll = async () => {
    setBusyAction("mfa-enroll");
    setNotice(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "LearnChemix Authenticator",
      });
      if (error || !data) {
        setNotice({
          variant: "danger",
          text: "Không thể khởi tạo mã QR 2FA (kiểm tra đã bật MFA TOTP trên Supabase).",
        });
        setBusyAction(null);
        return;
      }
      setMfaFactorId(data.id);
      setMfaQrCode(data.totp.qr_code);
      setMfaSecret(data.totp.secret);
      setBusyAction(null);
    } catch {
      setNotice({ variant: "danger", text: "Lỗi khi khởi tạo 2FA." });
      setBusyAction(null);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId || mfaCode.trim().length !== 6) {
      setNotice({ variant: "danger", text: "Vui lòng nhập đủ 6 chữ số từ ứng dụng xác thực." });
      return;
    }

    setBusyAction("mfa-verify");
    setNotice(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaFactorId,
        code: mfaCode.trim(),
      });
      if (error) {
        setNotice({
          variant: "danger",
          text: "Mã xác thực 6 số không đúng hoặc đã hết hạn.",
        });
        setBusyAction(null);
        return;
      }

      setMfaCode("");
      setMfaQrCode(null);
      setMfaSecret(null);
      setBusyAction(null);
      setNotice({
        variant: "success",
        text: "Đã nâng cấp phiên đăng nhập lên 2FA (AAL2) thành công.",
      });
      await loadAccount();
    } catch {
      setNotice({ variant: "danger", text: "Không thể xác minh 2FA lúc này." });
      setBusyAction(null);
    }
  };

  const handleExportMyData = async () => {
    if (!accessToken) {
      return;
    }
    setBusyAction("export-data");
    setNotice(null);
    setExportSummary(null);

    const res = await exportMyUserData(accessToken);
    setBusyAction(null);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    const payload = res.data;
    const fileName = `learnchemix-my-data-${payload.exportedAt.slice(0, 10)}.json`;
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);

    const summary = `Đã tải xuống ${fileName}: ${payload.lessonProgress.length} bài học, ${payload.experimentViews.length} thí nghiệm, ${payload.gameSessions.length} phiên trò chơi, ${payload.xpTransactions.length} giao dịch XP, ${payload.aiConversations.length} hội thoại AI.`;
    setExportSummary(summary);
    setNotice({ variant: "success", text: summary });
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      return;
    }
    if (deletePhrase.trim() !== DELETE_ACCOUNT_CONFIRMATION_PHRASE) {
      setNotice({
        variant: "danger",
        text: `Vui lòng nhập chính xác "${DELETE_ACCOUNT_CONFIRMATION_PHRASE}" để xác nhận xóa tài khoản.`,
      });
      return;
    }

    setBusyAction("delete-account");
    setNotice(null);

    const res = await requestMyAccountDeletion(accessToken, {
      confirmationPhrase: DELETE_ACCOUNT_CONFIRMATION_PHRASE,
      ...(deleteReason.trim().length > 0 ? { reason: deleteReason.trim() } : {}),
    });
    setBusyAction(null);

    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }

    clearPortalSummaryCache();
    if (isSupabaseConfigured()) {
      const supabase = getBrowserSupabaseClient();
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    }
    router.push("/login?deleted=1");
    router.refresh();
  };

  const handleSignOut = async () => {
    clearPortalSummaryCache();
    if (isSupabaseConfigured()) {
      const supabase = getBrowserSupabaseClient();
      await supabase.auth.signOut();
    }
    router.push("/login");
    router.refresh();
  };

  if (state === "loading") {
    return <LoadingState title="Đang tải hồ sơ tài khoản và trạng thái bảo mật..." />;
  }

  if (state === "unauthenticated") {
    return (
      <ForbiddenState
        title="Bạn chưa đăng nhập"
        description="Vui lòng đăng nhập tài khoản Học sinh, Giáo viên hoặc Quản trị viên để quản lý hồ sơ, đồng ý phụ huynh và bảo mật 2FA."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập ngay
          </Link>
        }
      />
    );
  }

  if (state === "error" || !user) {
    return (
      <ErrorState
        title="Không thể tải hồ sơ tài khoản"
        description={errorMessage ?? "Đã xảy ra lỗi không xác định."}
        onRetry={() => void loadAccount()}
      />
    );
  }

  const isAdminUser = user.roles.some((r) =>
    ["SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT", "ANALYST"].includes(r),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-4">
          <Avatar displayName={user.displayName} size="lg" tone="coral" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {user.roles.map((r) => (
                <Badge key={r} variant="periwinkle">
                  {ROLE_LABELS[r] ?? r}
                </Badge>
              ))}
              {user.grade ? (
                <Badge variant="neutral">{user.grade.name}</Badge>
              ) : null}
              <Badge variant={user.mfaVerified ? "mint" : "sun"}>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {user.mfaVerified ? "Phiên 2FA (AAL2)" : "Chưa xác minh 2FA (AAL1)"}
              </Badge>
            </div>
            <h1 className="text-2xl font-extrabold text-[var(--text-ink)]">
              {user.displayName}
            </h1>
            <p className="text-sm text-[var(--text-soft)]">{user.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdminUser ? (
            <Link
              href="/admin/users"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--bg-canvas)]"
            >
              Mở khu Quản trị
            </Link>
          ) : null}
          <Button type="button" variant="secondary" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất
          </Button>
        </div>
      </div>

      {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Hồ sơ cá nhân &amp; Cài đặt</CardTitle>
            <CardDescription>
              Thu thập dữ liệu tối thiểu; chỉ tên hiển thị và khối lớp xuất hiện
              trên bảng xếp hạng.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <FormField id="acc-display-name" label="Tên hiển thị" required>
                <Input
                  id="acc-display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="acc-dob" label="Ngày sinh">
                  <Input
                    id="acc-dob"
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                  />
                </FormField>
                <FormField id="acc-grade" label="Khối lớp">
                  <Select
                    id="acc-grade"
                    value={gradeId}
                    onChange={(e) => setGradeId(e.target.value)}
                  >
                    <option value="">-- Không chọn --</option>
                    {grades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.level})
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <FormField
                id="acc-weekly-goal"
                label="Mục tiêu học tập mỗi tuần (phút)"
              >
                <Input
                  id="acc-weekly-goal"
                  type="number"
                  min={15}
                  max={2400}
                  value={weeklyGoalMinutes}
                  onChange={(e) => setWeeklyGoalMinutes(Number(e.target.value))}
                />
              </FormField>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={showOnLeaderboard}
                  onChange={(e) => setShowOnLeaderboard(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-periwinkle)]"
                />
                <span>Hiển thị tên hiển thị của tôi trên bảng xếp hạng toàn server</span>
              </label>

              <Button
                type="submit"
                variant="primary"
                disabled={busyAction === "profile"}
              >
                {busyAction === "profile" ? "Đang lưu..." : "Lưu thay đổi"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card id="parental-consent">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Đồng ý phụ huynh (QD-08)</CardTitle>
              <Badge
                variant={
                  user.parentalConsent?.consentStatus === "VERIFIED"
                    ? "mint"
                    : user.parentalConsent?.consentStatus === "REVOKED"
                      ? "danger"
                      : "sun"
                }
              >
                {user.parentalConsent?.consentStatus ??
                  (user.isUnder16 ? "CHƯA XÁC NHẬN" : "KHÔNG BẮT BUỘC")}
              </Badge>
            </div>
            <CardDescription>
              Học sinh dưới 16 tuổi cần phụ huynh xác nhận qua email trước khi
              mua hoặc gia hạn gói Premium.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {eligibility ? (
              <Alert
                variant={eligibility.eligible ? "success" : "warning"}
                title={
                  eligibility.eligible
                    ? "Đủ điều kiện thanh toán gói nâng cao"
                    : "Chưa đủ điều kiện thanh toán gói nâng cao"
                }
              >
                {eligibility.reason ??
                  "Tài khoản đã đáp ứng điều kiện về độ tuổi / xác nhận phụ huynh."}
              </Alert>
            ) : null}

            {user.parentalConsent ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm">
                <p>
                  Email phụ huynh:{" "}
                  <strong>{user.parentalConsent.guardianEmailMasked}</strong>
                </p>
                <p className="text-[var(--text-soft)]">
                  Phiên bản chính sách: {user.parentalConsent.policyVersion}
                </p>
              </div>
            ) : null}

            <form onSubmit={handleRequestConsent} className="space-y-3">
              <FormField
                id="guardian-email"
                label="Email phụ huynh / người giám hộ"
                hint="Không được trùng với email của học sinh."
              >
                <Input
                  id="guardian-email"
                  type="email"
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  placeholder="phuhuynh@example.com"
                />
              </FormField>
              <div className="flex flex-wrap gap-2.5">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    !guardianEmail.trim() || busyAction === "consent-request"
                  }
                >
                  {busyAction === "consent-request"
                    ? "Đang gửi email..."
                    : "Gửi yêu cầu xác nhận phụ huynh"}
                </Button>
                {user.parentalConsent &&
                user.parentalConsent.consentStatus !== "REVOKED" ? (
                  <Button
                    type="button"
                    variant="danger"
                    disabled={busyAction === "consent-revoke"}
                    onClick={handleRevokeConsent}
                  >
                    Rút lại đồng ý
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>

        {user.roles.includes("TEACHER") ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="inline-flex items-center gap-2">
                  <GraduationCap
                    className="h-5 w-5 text-[var(--brand-mint)]"
                    aria-hidden="true"
                  />
                  Hồ sơ Giáo viên (QD-14)
                </CardTitle>
                <Badge
                  variant={
                    user.teacherProfile?.verificationStatus === "VERIFIED"
                      ? "mint"
                      : user.teacherProfile?.verificationStatus === "PENDING"
                        ? "sun"
                        : "danger"
                  }
                >
                  {user.teacherProfile?.verificationStatus ?? "UNVERIFIED"}
                </Badge>
              </div>
              <CardDescription>
                Chỉ Giáo viên ở trạng thái VERIFIED mới được mở lớp, giao bài và
                tải tài nguyên TEACHER_ONLY.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {teacherOverview ? (
                <Alert variant="success" title="Không gian Giáo viên đã mở khóa">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Đã xác minh tại {teacherOverview.schoolName} ({teacherOverview.province}).
                  </span>
                </Alert>
              ) : (
                <Alert variant="warning" title="Đang chờ xác minh từ SUPER_ADMIN">
                  Bạn vẫn có thể xem học liệu công khai; các tính năng lớp học sẽ
                  mở sau khi quản trị viên duyệt hồ sơ.
                </Alert>
              )}

              <form onSubmit={handleSaveTeacherProfile} className="space-y-3">
                <FormField id="teacher-school" label="Tên trường" required>
                  <Input
                    id="teacher-school"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                  />
                </FormField>
                <FormField id="teacher-province" label="Tỉnh / Thành phố" required>
                  <Input
                    id="teacher-province"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                  />
                </FormField>
                <div className="flex flex-wrap gap-2">
                  {grades.map((g) => {
                    const selected = teachingGradeIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setTeachingGradeIds((prev) =>
                            prev.includes(g.id)
                              ? prev.filter((item) => item !== g.id)
                              : [...prev, g.id],
                          )
                        }
                        className={
                          selected
                            ? "min-h-[44px] cursor-pointer rounded-xl border border-[var(--brand-mint)] bg-[var(--tint-mint)] px-3 py-1.5 text-sm font-bold text-[var(--text-ink)]"
                            : "min-h-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text-soft)]"
                        }
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={busyAction === "teacher-profile"}
                >
                  {busyAction === "teacher-profile"
                    ? "Đang cập nhật..."
                    : "Lưu & gửi duyệt hồ sơ GV"}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : null}

        <Card id="security-2fa">
          <CardHeader>
            <CardTitle className="inline-flex items-center gap-2">
              <UserCheck
                className="h-5 w-5 text-[var(--brand-periwinkle)]"
                aria-hidden="true"
              />
              Xác thực 2 yếu tố (2FA TOTP)
            </CardTitle>
            <CardDescription>
              Bắt buộc cho 4 vai trò Quản trị (`SUPER_ADMIN`, `CONTENT_EDITOR`,
              `SUPPORT_AGENT`, `ANALYST`) theo QD-04.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {user.mfaVerified ? (
              <Alert variant="success" title="Phiên hiện tại đã đạt chuẩn 2FA (AAL2)">
                Bạn có thể truy cập đầy đủ các trang Quản trị đúng vai trò RBAC
                của mình.
              </Alert>
            ) : (
              <Alert
                variant={isAdminUser ? "warning" : "info"}
                title={
                  isAdminUser
                    ? "Tài khoản quản trị cần xác minh 2FA để mở /admin"
                    : "Khuyến nghị bật 2FA để tăng bảo mật tài khoản"
                }
              >
                Dùng Google Authenticator / Microsoft Authenticator quét mã QR và
                nhập mã 6 số để nâng phiên lên AAL2.
              </Alert>
            )}

            {!mfaFactorId ? (
              <Button
                type="button"
                variant="secondary"
                disabled={busyAction === "mfa-enroll"}
                onClick={handleStartMfaEnroll}
              >
                {busyAction === "mfa-enroll"
                  ? "Đang tạo mã QR..."
                  : "Thiết lập ứng dụng 2FA mới"}
              </Button>
            ) : null}

            {mfaQrCode && mfaQrCode.startsWith("data:image/svg+xml") ? (
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-center">
                <Image
                  src={mfaQrCode}
                  alt="Mã QR thiết lập 2FA TOTP"
                  width={176}
                  height={176}
                  unoptimized
                  className="mx-auto h-44 w-44 rounded-lg border border-[var(--border-subtle)] bg-white p-2"
                />
                {mfaSecret ? (
                  <p className="break-all font-mono text-xs text-[var(--text-soft)]">
                    Mã thủ công: {mfaSecret}
                  </p>
                ) : null}
              </div>
            ) : null}

            {mfaFactorId && !user.mfaVerified ? (
              <form onSubmit={handleVerifyMfa} className="space-y-3">
                <FormField id="mfa-code" label="Mã xác thực 6 chữ số" required>
                  <Input
                    id="mfa-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                  />
                </FormField>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={busyAction === "mfa-verify"}
                >
                  {busyAction === "mfa-verify"
                    ? "Đang xác minh..."
                    : "Xác minh mã 2FA (nâng lên AAL2)"}
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* W15 — Quyền riêng tư, Xuất & Xóa dữ liệu cá nhân (01-bao-mat-va-tre-em.md) */}
      <Card id="privacy">
        <CardHeader>
          <CardTitle className="inline-flex items-center gap-2">
            <ShieldAlert
              className="h-5 w-5 text-[var(--brand-periwinkle)]"
              aria-hidden="true"
            />
            Quyền riêng tư, Xuất &amp; Xóa dữ liệu cá nhân
          </CardTitle>
          <CardDescription>
            Bạn và phụ huynh có quyền tải bản sao toàn bộ dữ liệu học tập đã lưu
            hoặc yêu cầu xóa và ẩn danh hóa tài khoản bất cứ lúc nào.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-sm font-extrabold text-[var(--text-ink)]">
                Xuất bản sao dữ liệu cá nhân (JSON)
              </p>
              <p className="text-xs text-[var(--text-soft)]">
                Bao gồm hồ sơ cơ bản, cài đặt, trạng thái đồng ý phụ huynh, tiến
                độ bài học, thí nghiệm, trò chơi, lịch sử XP và hội thoại AI
                (không chứa khóa bí mật hệ thống).
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={busyAction === "export-data"}
              onClick={() => void handleExportMyData()}
              className="shrink-0"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {busyAction === "export-data"
                ? "Đang tạo bản sao..."
                : "Tải bản sao dữ liệu"}
            </Button>
          </div>

          {exportSummary ? (
            <Alert variant="success" title="Xuất dữ liệu thành công">
              {exportSummary}
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-[var(--text-ink)]">
                  Gói dịch vụ hiện tại:{" "}
                  {monetizationSummary?.effectivePlan.name ?? "Miễn phí"}
                </p>
                <Badge
                  variant={
                    monetizationSummary?.adFree ? "mint" : "neutral"
                  }
                >
                  {monetizationSummary?.effectivePlan.code ?? "FREE"}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-soft)]">
                {monetizationSummary?.activeSubscription
                  ? `Hiệu lực đến ${new Date(
                      monetizationSummary.activeSubscription.expiresAt,
                    ).toLocaleDateString("vi-VN")} · Gia hạn thủ công (không tự động trừ tiền).`
                  : "Bạn đang dùng gói Miễn phí. Nâng cấp Học sinh Premium hoặc Giáo viên Pro để mở rộng AI, Quiz và tắt quảng cáo."}
              </p>
              {recentTransactions.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs text-[var(--text-soft)]">
                  {recentTransactions.slice(0, 3).map((tx) => (
                    <li key={tx.id}>
                      <span className="font-mono font-semibold text-[var(--text-ink)]">
                        {tx.providerTxnRef}
                      </span>{" "}
                      · {tx.planName} · {tx.amountVnd.toLocaleString("vi-VN")} đ ·{" "}
                      <strong>{tx.status}</strong>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <Link
              href="/pricing"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-xs font-bold text-white"
            >
              Xem bảng giá &amp; Nâng cấp
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[var(--text-ink)]">
                Chính sách quyền riêng tư &amp; Trung tâm trợ giúp
              </p>
              <p className="text-xs text-[var(--text-soft)]">
                Tìm hiểu nguyên tắc thu thập tối thiểu, bảo vệ học sinh &lt;16
                tuổi và Tổng đài Quốc gia 111.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/privacy"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-bold text-[var(--brand-periwinkle)] hover:bg-[var(--tint-periwinkle)]"
              >
                Đọc chính sách →
              </Link>
              <Link
                href="/help"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--bg-surface)]"
              >
                Trung tâm trợ giúp
              </Link>
            </div>
          </div>

          <form
            onSubmit={handleDeleteAccount}
            className="space-y-4 rounded-2xl border border-[var(--state-danger)]/35 bg-[var(--tint-danger)]/35 p-4 sm:p-5"
          >
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-extrabold text-[var(--state-danger)]">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Yêu cầu xóa tài khoản &amp; ẩn danh hóa dữ liệu
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-ink)]">
                Hành động này sẽ đóng tài khoản vĩnh viễn, ẩn danh hóa email và
                hồ sơ cá nhân, xóa toàn bộ hội thoại Trợ lý AI, thu hồi đồng ý
                phụ huynh và gỡ bạn khỏi Bảng xếp hạng. Hành động không thể hoàn
                tác.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField
                id="delete-confirm-phrase"
                label={`Nhập chính xác "${DELETE_ACCOUNT_CONFIRMATION_PHRASE}" để xác nhận`}
                required
              >
                <Input
                  id="delete-confirm-phrase"
                  type="text"
                  value={deletePhrase}
                  onChange={(e) => setDeletePhrase(e.target.value)}
                  placeholder={DELETE_ACCOUNT_CONFIRMATION_PHRASE}
                />
              </FormField>

              <FormField
                id="delete-reason"
                label="Lý do (tùy chọn)"
              >
                <Textarea
                  id="delete-reason"
                  rows={2}
                  maxLength={500}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Góp ý ngắn để chúng mình cải thiện tốt hơn..."
                />
              </FormField>
            </div>

            <Button
              type="submit"
              variant="danger"
              disabled={
                busyAction === "delete-account" ||
                deletePhrase.trim() !== DELETE_ACCOUNT_CONFIRMATION_PHRASE
              }
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {busyAction === "delete-account"
                ? "Đang xóa và ẩn danh hóa..."
                : "Xác nhận xóa vĩnh viễn tài khoản"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, GraduationCap, ShieldAlert, UserPlus } from "lucide-react";
import type { GradeDto, RegisterResponseDto, SelfRegisterRoleCode } from "@learnchemix/api-contracts";
import {
  CURRENT_TERMS_VERSION,
  isUnder16,
  registerRequestSchema,
} from "@learnchemix/shared-validation";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  Select,
  Tabs,
} from "@learnchemix/ui";
import { fetchGrades, registerAccount } from "@/lib/api-client/auth";
import { AuthSplitShell } from "./auth-split-shell";

export function RegisterForm() {
  const [role, setRole] = React.useState<SelfRegisterRoleCode>("STUDENT");
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [gradesLoading, setGradesLoading] = React.useState(true);

  const [displayName, setDisplayName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [gradeId, setGradeId] = React.useState("");
  const [schoolName, setSchoolName] = React.useState("");
  const [province, setProvince] = React.useState("");
  const [teachingGradeIds, setTeachingGradeIds] = React.useState<string[]>([]);
  const [termsAccepted, setTermsAccepted] = React.useState(false);

  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [registered, setRegistered] = React.useState<RegisterResponseDto | null>(
    null,
  );

  React.useEffect(() => {
    let active = true;
    void fetchGrades().then((res) => {
      if (!active) {
        return;
      }
      if (res.ok) {
        setGrades(res.data);
      }
      setGradesLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const minorNotice = React.useMemo(
    () => role === "STUDENT" && dateOfBirth.length === 10 && isUnder16(dateOfBirth),
    [role, dateOfBirth],
  );

  const toggleTeachingGrade = (id: string) => {
    setTeachingGradeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setServerError(null);

    const candidate = {
      email: email.trim(),
      password,
      displayName: displayName.trim(),
      role,
      ...(dateOfBirth ? { dateOfBirth } : {}),
      ...(role === "STUDENT" && gradeId ? { gradeId } : {}),
      termsAccepted,
      termsVersion: CURRENT_TERMS_VERSION,
      ...(role === "TEACHER"
        ? {
            schoolName: schoolName.trim(),
            province: province.trim(),
            teachingGradeIds,
          }
        : {}),
    };

    const parsed = registerRequestSchema.safeParse(candidate);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    const res = await registerAccount(parsed.data);
    setSubmitting(false);

    if (!res.ok) {
      setServerError(res.message);
      if (res.details) {
        const apiFieldErrors: Record<string, string> = {};
        for (const detail of res.details) {
          if (detail.field) {
            apiFieldErrors[detail.field] = detail.issue;
          }
        }
        setFieldErrors(apiFieldErrors);
      }
      return;
    }

    setRegistered(res.data);
  };

  if (registered) {
    return (
      <Card className="mx-auto w-full max-w-[560px]">
        <CardHeader className="space-y-2">
          <Badge variant="mint" className="w-fit">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Đăng ký thành công
          </Badge>
          <CardTitle className="text-2xl">
            Chào mừng {registered.displayName} đến với LearnChemix
          </CardTitle>
          <CardDescription>{registered.message}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {registered.teacherVerificationStatus === "PENDING" ? (
            <Alert variant="warning" title="Hồ sơ Giáo viên đang chờ xác minh (QD-14)">
              Quản trị viên sẽ đối chiếu thông tin trường/tỉnh của bạn trước khi
              mở không gian tạo lớp, giao bài và tải giáo án riêng cho giáo viên.
            </Alert>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Chuyển tới trang Đăng nhập
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-ink)]"
            >
              Về trang chủ
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <AuthSplitShell
      mode="register"
      title="Tạo tài khoản LearnChemix"
      description="Chọn đúng vai trò của bạn. Vai trò quản trị không thể tự đăng ký công khai."
    >
      <div className="space-y-5">
        <Tabs
          activeTabId={role}
          onTabChange={(val) => {
            setRole(val as SelfRegisterRoleCode);
            setFieldErrors({});
          }}
          ariaLabel="Chọn vai trò đăng ký"
          items={[
            { id: "STUDENT", label: "Học sinh (Lớp 8–12)", content: null },
            { id: "TEACHER", label: "Giáo viên Hóa học", content: null },
          ]}
        />

        {serverError ? (
          <Alert variant="danger" title="Không thể tạo tài khoản">
            {serverError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="reg-display-name"
              label="Tên hiển thị"
              required
              error={fieldErrors["displayName"]}
              hint="Hiển thị trên bảng xếp hạng và lớp học."
            >
              <Input
                id="reg-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="VD: Minh Anh"
                hasError={Boolean(fieldErrors["displayName"])}
              />
            </FormField>

            <FormField
              id="reg-email"
              label="Địa chỉ email"
              required
              error={fieldErrors["email"]}
            >
              <Input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@example.com"
                hasError={Boolean(fieldErrors["email"])}
              />
            </FormField>
          </div>

          <FormField
            id="reg-password"
            label="Mật khẩu"
            required
            error={fieldErrors["password"]}
            hint="Tối thiểu 8 ký tự, gồm cả chữ cái và chữ số."
          >
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tạo mật khẩu an toàn"
              hasError={Boolean(fieldErrors["password"])}
            />
          </FormField>

          {role === "STUDENT" ? (
            <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  id="reg-dob"
                  label="Ngày sinh"
                  required
                  error={fieldErrors["dateOfBirth"]}
                  hint="Dùng để áp dụng bảo vệ trẻ em dưới 16 tuổi."
                >
                  <Input
                    id="reg-dob"
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    hasError={Boolean(fieldErrors["dateOfBirth"])}
                  />
                </FormField>

                <FormField
                  id="reg-grade"
                  label="Khối lớp hiện tại"
                  error={fieldErrors["gradeId"]}
                  hint={gradesLoading ? "Đang tải khối lớp..." : "Lớp 8 đến Lớp 12"}
                >
                  <Select
                    id="reg-grade"
                    value={gradeId}
                    onChange={(e) => setGradeId(e.target.value)}
                    disabled={gradesLoading}
                  >
                    <option value="">-- Chọn khối lớp (tùy chọn) --</option>
                    {grades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.level})
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              {minorNotice ? (
                <Alert variant="info" title="Lưu ý dành cho học sinh dưới 16 tuổi (QD-08)">
                  Bạn vẫn được tự đăng ký và học miễn phí ngay. Khi nâng cấp gói
                  Premium sau này, hệ thống sẽ gửi email xin xác nhận đồng ý của
                  phụ huynh hoặc người giám hộ.
                </Alert>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--tint-mint)]/35 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-ink)]">
                <GraduationCap className="h-4 w-4 text-[var(--brand-mint)]" aria-hidden="true" />
                Thông tin xác minh Giáo viên (chờ duyệt PENDING — QD-14)
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  id="reg-school"
                  label="Tên trường đang công tác"
                  required
                  error={fieldErrors["schoolName"]}
                >
                  <Input
                    id="reg-school"
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="VD: THPT Chu Văn An"
                    hasError={Boolean(fieldErrors["schoolName"])}
                  />
                </FormField>

                <FormField
                  id="reg-province"
                  label="Tỉnh / Thành phố"
                  required
                  error={fieldErrors["province"]}
                >
                  <Input
                    id="reg-province"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    placeholder="VD: Hà Nội"
                    hasError={Boolean(fieldErrors["province"])}
                  />
                </FormField>
              </div>

              <FormField
                id="reg-teaching-grades"
                label="Khối lớp giảng dạy"
                required
                error={fieldErrors["teachingGradeIds"]}
              >
                <div
                  id="reg-teaching-grades"
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Chọn khối lớp giảng dạy"
                >
                  {grades.map((g) => {
                    const checked = teachingGradeIds.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => toggleTeachingGrade(g.id)}
                        aria-pressed={checked}
                        className={
                          checked
                            ? "inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-[var(--brand-mint)] bg-[var(--tint-mint)] px-3.5 py-2 text-sm font-bold text-[var(--text-ink)]"
                            : "inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
                        }
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              </FormField>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-ink)]">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--brand-periwinkle)]"
              />
              <span>
                Tôi đồng ý với{" "}
                <Link
                  href="/privacy"
                  className="font-bold text-[var(--brand-periwinkle)] underline"
                >
                  Điều khoản sử dụng và Chính sách bảo vệ an toàn học sinh
                </Link>{" "}
                (phiên bản <strong>{CURRENT_TERMS_VERSION}</strong>).
              </span>
            </label>
            {fieldErrors["termsAccepted"] ? (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--state-danger)]">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {fieldErrors["termsAccepted"]}
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            variant="coral"
            className="w-full"
            disabled={submitting}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {submitting
              ? "Đang tạo tài khoản..."
              : role === "TEACHER"
                ? "Đăng ký tài khoản Giáo viên"
                : "Đăng ký tài khoản Học sinh"}
          </Button>
        </form>
      </div>
    </AuthSplitShell>
  );
}

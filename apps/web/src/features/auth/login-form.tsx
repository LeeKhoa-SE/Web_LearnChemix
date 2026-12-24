"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Lock, LogIn, Mail } from "lucide-react";
import { Alert, Button, FormField, Input } from "@learnchemix/ui";
import { AuthSplitShell } from "./auth-split-shell";
import {
  loginFormSchema,
  type LoginFormValues,
} from "@learnchemix/shared-validation";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import { resolvePostLoginPath, sanitizeNextPath } from "@/lib/auth/navigation";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";
import {
  clearPortalSummaryCache,
  useBrowserSession,
} from "@/lib/auth/use-browser-session";

const CALLBACK_ERROR_MESSAGES: Record<string, string> = {
  missing_code: "Thiếu mã xác thực từ nhà cung cấp đăng nhập. Vui lòng thử lại.",
  auth_unconfigured: "Hệ thống xác thực Supabase chưa được cấu hình trên máy khách.",
  callback_failed:
    "Không thể hoàn tất phiên đăng nhập OAuth hoặc liên kết email. Vui lòng thử lại.",
};

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackError = searchParams.get("error");
  const accountDeleted = searchParams.get("deleted") === "1";
  const nextParam = searchParams.get("next");
  const { ready: sessionReady, accessToken: existingToken } =
    useBrowserSession();
  const alreadySignedIn =
    sessionReady && Boolean(existingToken) && !callbackError && !accountDeleted;

  const [serverError, setServerError] = React.useState<string | null>(
    callbackError
      ? (CALLBACK_ERROR_MESSAGES[callbackError] ??
          "Đăng nhập chưa hoàn tất. Vui lòng thử lại.")
      : null,
  );
  const [oauthPending, setOauthPending] = React.useState<"google" | "azure" | null>(
    null,
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError(
        "Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY.",
      );
      return;
    }

    try {
      const supabase = getBrowserSupabaseClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error || !data.session?.access_token) {
        setServerError(
          "Email hoặc mật khẩu chưa chính xác, hoặc tài khoản chưa xác nhận email.",
        );
        return;
      }

      const meRes = await fetchCurrentUser(data.session.access_token);
      if (!meRes.ok) {
        clearPortalSummaryCache();
        await supabase.auth.signOut();
        setServerError(meRes.message);
        return;
      }

      const targetPath = resolvePostLoginPath(meRes.data, nextParam);
      router.replace(targetPath);
      router.refresh();
    } catch {
      setServerError("Không thể kết nối tới dịch vụ đăng nhập. Vui lòng thử lại.");
    }
  };

  const handleOAuth = async (provider: "google" | "azure") => {
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError(
        "Chưa cấu hình Supabase trên môi trường hiện tại để đăng nhập OAuth.",
      );
      return;
    }
    setOauthPending(provider);
    try {
      const supabase = getBrowserSupabaseClient();
      const origin = window.location.origin;
      const safeNext = sanitizeNextPath(nextParam, "/dashboard");
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${origin}/api/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });
      if (error) {
        setServerError("Không thể mở cổng đăng nhập OAuth lúc này.");
        setOauthPending(null);
      }
    } catch {
      setServerError("Không thể khởi tạo đăng nhập OAuth. Vui lòng thử lại.");
      setOauthPending(null);
    }
  };

  return (
    <AuthSplitShell
      mode="login"
      title="Chào mừng bạn quay lại!"
      description="Đăng nhập để tiếp tục hành trình học Hóa lớp 8–12 trên trình duyệt."
    >
      <div className="space-y-5">
        {alreadySignedIn ? (
          <Alert variant="info" title="Bạn đang đăng nhập LearnChemix">
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <span>Phiên đăng nhập của bạn vẫn đang hoạt động.</span>
              <Link
                href={sanitizeNextPath(nextParam, "/dashboard")}
                className="inline-flex min-h-[36px] items-center rounded-lg bg-[var(--brand-periwinkle)] px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-95"
              >
                Tiếp tục vào Tổng quan học tập →
              </Link>
            </div>
          </Alert>
        ) : null}

        {accountDeleted ? (
          <Alert variant="info" title="Tài khoản đã được xóa & ẩn danh hóa">
            Toàn bộ dữ liệu cá nhân và lịch sử Trợ lý AI của bạn đã được xóa/ẩn
            danh hóa an toàn theo yêu cầu.
          </Alert>
        ) : null}

        {serverError ? (
          <Alert variant="danger" title="Không thể đăng nhập">
            {serverError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField
            id="login-email"
            label="Địa chỉ email"
            required
            error={errors.email?.message}
          >
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="hocsinh@truonghoc.edu.vn"
              hasError={Boolean(errors.email)}
              {...register("email")}
            />
          </FormField>

          <FormField
            id="login-password"
            label="Mật khẩu"
            required
            error={errors.password?.message}
          >
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu của bạn"
              hasError={Boolean(errors.password)}
              {...register("password")}
            />
          </FormField>

          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-soft)]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Mật khẩu được bảo vệ bởi Supabase Auth
            </span>
            <Link
              href="/forgot-password"
              className="inline-flex min-h-[44px] items-center font-bold text-[var(--brand-periwinkle)] hover:underline"
            >
              Quên mật khẩu?
            </Link>
          </div>

          <Button
            type="submit"
            variant="coral"
            className="w-full"
            disabled={isSubmitting || oauthPending !== null}
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {isSubmitting ? "Đang xác thực..." : "Đăng nhập"}
          </Button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-1 border-t border-[var(--border-subtle)]" />
          <span className="px-3 text-xs font-semibold text-[var(--text-soft)]">
            Hoặc tiếp tục với tài khoản
          </span>
          <div className="flex-1 border-t border-[var(--border-subtle)]" />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting || oauthPending !== null}
            onClick={() => handleOAuth("google")}
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            {oauthPending === "google" ? "Đang chuyển..." : "Đăng nhập bằng Google"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting || oauthPending !== null}
            onClick={() => handleOAuth("azure")}
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            {oauthPending === "azure" ? "Đang chuyển..." : "Đăng nhập bằng Microsoft"}
          </Button>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4 py-3 text-xs leading-relaxed text-[var(--text-soft)]">
          <p className="font-bold text-[var(--text-ink)]">
            An toàn tài khoản học sinh &amp; Điều khoản sử dụng
          </p>
          <p className="mt-0.5">
            Tài khoản học sinh dưới 16 tuổi cần xác nhận của phụ huynh trước khi
            thực hiện thanh toán gói nâng cao.{" "}
            <Link
              href="/privacy"
              className="font-bold text-[var(--brand-periwinkle)] hover:underline"
            >
              Xem Chính sách quyền riêng tư
            </Link>
          </p>
        </div>
      </div>
    </AuthSplitShell>
  );
}

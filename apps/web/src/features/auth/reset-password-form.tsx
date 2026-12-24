"use client";

import * as React from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { CheckCircle2, Lock } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
} from "@learnchemix/ui";
import {
  resetPasswordFormSchema,
  type z,
} from "@learnchemix/shared-validation";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

type ResetPasswordValues = z.infer<typeof resetPasswordFormSchema>;

export function ResetPasswordForm() {
  const [done, setDone] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: ResetPasswordValues) => {
    setServerError(null);
    if (!isSupabaseConfigured()) {
      setServerError("Hệ thống xác thực Supabase chưa được cấu hình.");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase.auth.updateUser({
      password: values.password,
    });
    if (error) {
      setServerError(
        "Liên kết đặt lại mật khẩu không còn hiệu lực hoặc bạn chưa mở từ email khôi phục.",
      );
      return;
    }
    setDone(true);
  };

  return (
    <Card className="mx-auto w-full max-w-[480px]">
      <CardHeader className="space-y-2">
        <CardTitle className="text-2xl">Đặt mật khẩu mới</CardTitle>
        <CardDescription>
          Nhập mật khẩu mới cho tài khoản LearnChemix của bạn.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {done ? (
          <div className="space-y-4">
            <Alert variant="success" title="Cập nhật mật khẩu thành công">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Mật khẩu mới đã được lưu. Bạn có thể đăng nhập lại ngay bây giờ.
              </span>
            </Alert>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2.5 text-sm font-bold text-white"
            >
              Đi tới trang Đăng nhập
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {serverError ? (
              <Alert variant="danger" title="Không thể đặt lại mật khẩu">
                {serverError}
              </Alert>
            ) : null}

            <FormField
              id="reset-password"
              label="Mật khẩu mới"
              required
              error={errors.password?.message}
              hint="Tối thiểu 8 ký tự, gồm chữ cái và chữ số."
            >
              <Input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                hasError={Boolean(errors.password)}
                {...register("password")}
              />
            </FormField>

            <FormField
              id="reset-confirm"
              label="Xác nhận mật khẩu mới"
              required
              error={errors.confirmPassword?.message}
            >
              <Input
                id="reset-confirm"
                type="password"
                autoComplete="new-password"
                hasError={Boolean(errors.confirmPassword)}
                {...register("confirmPassword")}
              />
            </FormField>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={isSubmitting}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {isSubmitting ? "Đang lưu mật khẩu..." : "Lưu mật khẩu mới"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

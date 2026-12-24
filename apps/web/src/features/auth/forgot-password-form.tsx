"use client";

import * as React from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { KeyRound, MailCheck } from "lucide-react";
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
  forgotPasswordRequestSchema,
  type ForgotPasswordRequest,
} from "@learnchemix/shared-validation";
import { requestPasswordReset } from "@/lib/api-client/auth";

export function ForgotPasswordForm() {
  const [neutralMessage, setNeutralMessage] = React.useState<string | null>(
    null,
  );
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordRequest>({
    resolver: zodResolver(forgotPasswordRequestSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotPasswordRequest) => {
    setServerError(null);
    setNeutralMessage(null);
    const res = await requestPasswordReset(values);
    if (!res.ok) {
      setServerError(res.message);
      return;
    }
    setNeutralMessage(res.data.message);
  };

  return (
    <Card className="mx-auto w-full max-w-[480px]">
      <CardHeader className="space-y-2">
        <CardTitle className="text-2xl">Khôi phục mật khẩu</CardTitle>
        <CardDescription>
          Nhập địa chỉ email tài khoản của bạn. Hệ thống sẽ gửi liên kết đặt lại
          mật khẩu nếu email hợp lệ.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {neutralMessage ? (
          <Alert variant="success" title="Đã tiếp nhận yêu cầu">
            <span className="inline-flex items-center gap-2">
              <MailCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              {neutralMessage}
            </span>
          </Alert>
        ) : null}

        {serverError ? (
          <Alert variant="danger" title="Không thể gửi yêu cầu">
            {serverError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField
            id="forgot-email"
            label="Địa chỉ email"
            required
            error={errors.email?.message}
          >
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="ban@example.com"
              hasError={Boolean(errors.email)}
              {...register("email")}
            />
          </FormField>

          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={isSubmitting}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {isSubmitting ? "Đang gửi yêu cầu..." : "Gửi liên kết đặt lại mật khẩu"}
          </Button>
        </form>

        <p className="text-center text-sm text-[var(--text-soft)]">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center font-bold text-[var(--brand-periwinkle)] hover:underline"
          >
            Quay lại trang Đăng nhập
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

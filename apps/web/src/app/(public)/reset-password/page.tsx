import type { Metadata } from "next";
import { CompactFooter, PublicNavbar } from "@/components/layout";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Đặt lại mật khẩu — LearnChemix",
};

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/reset-password" />
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <ResetPasswordForm />
      </main>
      <CompactFooter />
    </div>
  );
}

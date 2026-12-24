import type { Metadata } from "next";
import { CompactFooter, PublicNavbar } from "@/components/layout";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Khôi phục mật khẩu — LearnChemix",
};

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/forgot-password" />
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <ForgotPasswordForm />
      </main>
      <CompactFooter />
    </div>
  );
}

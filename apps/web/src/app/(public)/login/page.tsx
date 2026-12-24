import * as React from "react";
import type { Metadata } from "next";
import { LoadingState } from "@learnchemix/ui";
import { CompactFooter, PublicNavbar } from "@/components/layout";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = {
  title: "Đăng nhập — LearnChemix",
};

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/login" />
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <React.Suspense
          fallback={<LoadingState title="Đang tải trang đăng nhập..." />}
        >
          <LoginForm />
        </React.Suspense>
      </main>
      <CompactFooter />
    </div>
  );
}

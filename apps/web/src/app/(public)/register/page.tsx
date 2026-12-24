import type { Metadata } from "next";
import { CompactFooter, PublicNavbar } from "@/components/layout";
import { RegisterForm } from "@/features/auth/register-form";

export const metadata: Metadata = {
  title: "Tạo tài khoản — LearnChemix",
};

export default function RegisterPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/register" />
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <RegisterForm />
      </main>
      <CompactFooter />
    </div>
  );
}

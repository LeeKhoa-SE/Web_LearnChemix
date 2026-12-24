import type { Metadata } from "next";
import { AppPortalNavbar, CompactFooter } from "@/components/layout";
import { AccountWorkspace } from "@/features/account/account-workspace";

export const metadata: Metadata = {
  title: "Tài khoản & Bảo mật — LearnChemix",
};

export default function AccountPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <AppPortalNavbar activeHref="/account" />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <AccountWorkspace />
      </main>
      <CompactFooter />
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Drawer } from "@learnchemix/ui";
import { LearnChemixBrand } from "./brand-logo";
import { useBrowserSession } from "@/lib/auth/use-browser-session";

export interface PublicNavItem {
  label: string;
  href: string;
}

const DEFAULT_PUBLIC_LINKS: readonly PublicNavItem[] = [
  { label: "Trang chủ", href: "/" },
  { label: "Bài học", href: "/lessons" },
  { label: "Thí nghiệm", href: "/experiments" },
  { label: "Trò chơi", href: "/games" },
  { label: "Bảng xếp hạng", href: "/leaderboard" },
  { label: "Trợ giúp", href: "/help" },
];

export interface PublicNavbarProps {
  activeHref?: string;
  links?: readonly PublicNavItem[];
}

export function PublicNavbar({
  activeHref = "/",
  links = DEFAULT_PUBLIC_LINKS,
}: PublicNavbarProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { ready, accessToken } = useBrowserSession();
  const signedIn = ready && Boolean(accessToken);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label="LearnChemix — Trang chủ"
          className="flex min-h-[44px] shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
        >
          <LearnChemixBrand variant="light" size="md" />
        </Link>

        <nav
          aria-label="Điều hướng công khai"
          className="hidden items-center gap-6 lg:flex"
        >
          {links.map((item) => {
            const isActive = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "inline-flex min-h-[44px] items-center whitespace-nowrap text-sm font-bold text-[var(--brand-periwinkle)]"
                    : "inline-flex min-h-[44px] items-center whitespace-nowrap text-sm font-semibold text-[var(--text-ink)] transition-colors hover:text-[var(--brand-periwinkle)]"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
          {!ready ? (
            <div
              aria-hidden="true"
              className="h-[44px] w-[224px] animate-pulse rounded-xl bg-[var(--bg-canvas)]"
            />
          ) : signedIn ? (
            <>
              <Link
                href="/account"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)] transition-colors hover:bg-[var(--bg-canvas)]"
              >
                Tài khoản
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-95"
              >
                Vào Tổng quan →
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)] transition-colors hover:bg-[var(--bg-canvas)]"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl bg-[var(--brand-coral)] px-4 py-2 text-sm font-bold text-white shadow-xs transition-opacity hover:opacity-95"
              >
                Bắt đầu miễn phí
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Mở menu điều hướng"
          aria-expanded={mobileOpen}
          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-canvas)] lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="Điều hướng LearnChemix"
        side="right"
      >
        <div className="flex flex-col gap-4">
          <nav
            aria-label="Điều hướng công khai di động"
            className="flex flex-col gap-1.5"
          >
            {links.map((item) => {
              const isActive = item.href === activeHref;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={
                    isActive
                      ? "flex min-h-[44px] items-center rounded-xl bg-[var(--tint-periwinkle)] px-3.5 py-2 text-sm font-bold text-[var(--brand-periwinkle)]"
                      : "flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/privacy"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
            >
              Chính sách &amp; An toàn học sinh
            </Link>
          </nav>
          <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
            {signedIn ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2 text-sm font-bold text-white"
                >
                  Vào Tổng quan học tập
                </Link>
                <Link
                  href="/account"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
                >
                  Tài khoản &amp; Bảo mật
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-coral)] px-4 py-2 text-sm font-bold text-white"
                >
                  Bắt đầu miễn phí
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
                >
                  Đăng nhập
                </Link>
              </>
            )}
          </div>
        </div>
      </Drawer>
    </header>
  );
}

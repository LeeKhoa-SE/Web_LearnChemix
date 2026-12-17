"use client";

import * as React from "react";
import Link from "next/link";
import { Beaker, Menu } from "lucide-react";
import { Button, Drawer } from "@learnchemix/ui";

export interface PublicNavItem {
  label: string;
  href: string;
}

const DEFAULT_PUBLIC_LINKS: readonly PublicNavItem[] = [
  { label: "Trang chủ", href: "/" },
  { label: "Design System", href: "/design-system" },
  { label: "Bảng giá", href: "/design-system#pricing-tokens" },
  { label: "An toàn học sinh", href: "/design-system#states" },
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

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex min-h-[44px] items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
        >
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]">
            <Beaker className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-lg font-extrabold leading-tight tracking-tight text-[var(--text-ink)]">
              LearnChemix
            </span>
            <span className="block text-xs font-medium text-[var(--text-soft)]">
              Hóa học lớp 8–12 · THCS &amp; THPT
            </span>
          </span>
        </Link>

        <nav
          aria-label="Điều hướng công khai"
          className="hidden items-center gap-1 lg:flex"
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
                    ? "inline-flex min-h-[44px] items-center rounded-xl bg-[var(--tint-periwinkle)] px-3.5 py-2 text-sm font-bold text-[var(--brand-periwinkle)]"
                    : "inline-flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-soft)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          <Link
            href="/design-system"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)] transition-colors hover:bg-[var(--bg-canvas)]"
          >
            Xem UI Kit
          </Link>
          <Button variant="primary" type="button">
            Bắt đầu miễn phí
          </Button>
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
        <nav aria-label="Menu di động" className="flex flex-col gap-2">
          {links.map((item) => {
            const isActive = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "flex min-h-[44px] items-center rounded-xl bg-[var(--tint-periwinkle)] px-4 py-2.5 text-sm font-bold text-[var(--brand-periwinkle)]"
                    : "flex min-h-[44px] items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                }
              >
                {item.label}
              </Link>
            );
          })}
          <div className="mt-4 flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-4">
            <Link
              href="/design-system"
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
            >
              Xem UI Kit
            </Link>
            <Button
              variant="primary"
              type="button"
              onClick={() => setMobileOpen(false)}
            >
              Bắt đầu miễn phí
            </Button>
          </div>
        </nav>
      </Drawer>
    </header>
  );
}

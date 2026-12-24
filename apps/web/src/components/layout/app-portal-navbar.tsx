"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookOpen,
  ClipboardList,
  Flame,
  FlaskConical,
  Gamepad2,
  GraduationCap,
  Home,
  Lock,
  Menu,
  Shield,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { Avatar, Badge, Drawer } from "@learnchemix/ui";
import { LearnChemixBrand } from "./brand-logo";
import { fetchCurrentUser } from "@/lib/api-client/auth";
import { fetchStudentDashboard } from "@/lib/api-client/leaderboard";
import { resolveAdminHomeHref } from "@/lib/auth/navigation";
import {
  getCachedPortalSummary,
  setCachedPortalSummary,
  useBrowserSession,
  type PortalSessionSummary,
} from "@/lib/auth/use-browser-session";

interface AppPortalNavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
  isAi?: boolean;
}

const PORTAL_NAV_ITEMS: readonly AppPortalNavItem[] = [
  { href: "/dashboard", label: "Tổng quan", icon: Home },
  { href: "/lessons", label: "Bài học", icon: BookOpen },
  { href: "/experiments", label: "Thí nghiệm", icon: FlaskConical },
  { href: "/games", label: "Trò chơi", icon: Gamepad2 },
  { href: "/quizzes", label: "Bộ Quiz", icon: ClipboardList },
  { href: "/groups", label: "Nhóm học", icon: Users },
  { href: "/leaderboard", label: "Xếp hạng", icon: Trophy },
  { href: "/ai-tutor", label: "Trợ lý AI", icon: Sparkles, isAi: true },
];

const ADMIN_ROLE_SET = new Set([
  "SUPER_ADMIN",
  "CONTENT_EDITOR",
  "SUPPORT_AGENT",
  "ANALYST",
]);

export interface AppPortalNavbarProps {
  activeHref?: string;
}

/**
 * Thanh điều hướng Cổng học tập chuẩn Figma Web/Navbar/Student (W01–W28, W15).
 * - Dùng useBrowserSession + cache theo token để không nhấp nháy UI khách khi chuyển trang.
 * - Không vẽ chuông thông báo in-app giả (tuân thủ QD-11).
 * - Tự nạp trạng thái chuỗi ngày, XP, khóa AI (ActiveGameGuard) và quyền quản trị.
 */
export function AppPortalNavbar({ activeHref = "/dashboard" }: AppPortalNavbarProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { ready, accessToken } = useBrowserSession();
  const [session, setSession] = React.useState<PortalSessionSummary | null>(
    () => (accessToken ? getCachedPortalSummary(accessToken) : null),
  );
  const [loadingProfile, setLoadingProfile] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    if (!ready) {
      return;
    }

    if (!accessToken) {
      setSession(null);
      setLoadingProfile(false);
      return;
    }

    const cached = getCachedPortalSummary(accessToken);
    if (cached) {
      setSession(cached);
    } else {
      setLoadingProfile(true);
    }

    const load = async () => {
      try {
        const [meRes, dashRes] = await Promise.all([
          fetchCurrentUser(accessToken),
          fetchStudentDashboard(accessToken),
        ]);
        if (!active) {
          return;
        }
        if (!meRes.ok) {
          if (meRes.status === 401) {
            setSession(null);
          }
          setLoadingProfile(false);
          return;
        }
        const isAdmin = meRes.data.roles.some((r) => ADMIN_ROLE_SET.has(r));
        const nextSummary: PortalSessionSummary = {
          displayName: meRes.data.displayName,
          gradeName: meRes.data.grade?.name ?? null,
          totalXp: dashRes.ok ? dashRes.data.streak.totalXp : 0,
          streakDays: dashRes.ok ? dashRes.data.streak.currentStreakDays : 0,
          aiLocked: dashRes.ok
            ? Boolean(
                dashRes.data.activeGameSession ||
                  dashRes.data.activeQuizAttempt,
              )
            : false,
          isAdmin,
          adminHomeHref: resolveAdminHomeHref(meRes.data.roles),
          isTeacher: meRes.data.roles.includes("TEACHER"),
        };
        setCachedPortalSummary(accessToken, nextSummary);
        setSession(nextSummary);
        setLoadingProfile(false);
      } catch {
        if (active) {
          setLoadingProfile(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [ready, accessToken]);

  const logoHref = ready && !accessToken ? "/" : "/dashboard";

  return (
    <header className="sticky top-0 z-30 overflow-x-clip border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs">
      <div className="mx-auto flex min-h-[68px] w-full max-w-[1280px] items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link
          href={logoHref}
          aria-label="LearnChemix — Cổng học tập"
          className="flex min-h-[44px] shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
        >
          <LearnChemixBrand
            variant="light"
            size="sm"
            teacherBadge={Boolean(
              session?.isTeacher && activeHref.startsWith("/teacher"),
            )}
          />
        </Link>

        <nav
          aria-label="Điều hướng cổng học tập"
          className="hidden min-w-0 items-center gap-0.5 xl:flex"
        >
          {PORTAL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeHref === item.href ||
              (item.href !== "/dashboard" && activeHref.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--tint-periwinkle)] px-2.5 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
                    : "inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-semibold text-[var(--text-soft)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
                }
              >
                <Icon className="hidden h-3.5 w-3.5 shrink-0 2xl:block" aria-hidden="true" />
                <span>{item.label}</span>
                {item.isAi && session?.aiLocked ? (
                  <Lock
                    className="h-3.5 w-3.5 text-[#9A6300]"
                    aria-label="AI đang tạm khóa khi chơi"
                  />
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          {!ready || (Boolean(accessToken) && loadingProfile && !session) ? (
            <div
              aria-hidden="true"
              className="hidden h-[44px] w-[210px] animate-pulse rounded-full bg-[var(--bg-canvas)] sm:block"
            />
          ) : session ? (
            <>
              <Link
                href="/leaderboard"
                className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-warm)] bg-[var(--tint-butter)] px-2.5 py-1.5 text-xs font-extrabold text-[#8A5600] sm:inline-flex"
              >
                <Flame className="h-3.5 w-3.5 text-[var(--brand-coral)]" aria-hidden="true" />
                <span>{session.streakDays} ngày</span>
                <span aria-hidden="true">·</span>
                <span>{session.totalXp.toLocaleString("vi-VN")} XP</span>
              </Link>

              {session.isTeacher ? (
                <Link
                  href="/teacher"
                  className="hidden min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--brand-mint)]/40 bg-[var(--tint-mint)] px-2.5 py-2 text-xs font-bold text-[#146C56] hover:opacity-95 xl:inline-flex"
                >
                  <GraduationCap className="h-4 w-4" aria-hidden="true" />
                  Giáo viên
                </Link>
              ) : null}

              {session.isAdmin ? (
                <Link
                  href={session.adminHomeHref}
                  className="hidden min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-bold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)] xl:inline-flex"
                >
                  <Shield className="h-4 w-4 text-[var(--brand-periwinkle)]" aria-hidden="true" />
                  Quản trị
                </Link>
              ) : null}

              <Link
                href="/account"
                aria-current={activeHref === "/account" ? "page" : undefined}
                className={
                  activeHref === "/account"
                    ? "inline-flex min-h-[44px] items-center gap-2 rounded-full border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)]/50 py-1 pl-1 pr-1.5 sm:pr-2.5"
                    : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pl-1 pr-1.5 hover:bg-[var(--bg-canvas)] sm:pr-2.5"
                }
              >
                <Avatar displayName={session.displayName} size="sm" tone="coral" />
                <span className="hidden max-w-[104px] text-left sm:block">
                  <span className="block truncate text-xs font-bold leading-tight text-[var(--text-ink)]">
                    {session.displayName}
                  </span>
                  <span className="block truncate text-[11px] font-medium text-[var(--text-soft)]">
                    {session.gradeName ?? "Tài khoản"}
                  </span>
                </span>
              </Link>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl bg-[var(--brand-coral)] px-3.5 py-2 text-xs font-bold text-white"
              >
                Tạo tài khoản
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Mở menu cổng học tập"
            aria-expanded={mobileOpen}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-canvas)] xl:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="Cổng học tập LearnChemix"
        side="right"
      >
        <div className="flex flex-col gap-4">
          {session ? (
            <div className="flex items-center gap-3 rounded-xl bg-[var(--bg-canvas)] p-3">
              <Avatar displayName={session.displayName} size="md" tone="coral" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--text-ink)]">
                  {session.displayName}
                </p>
                <p className="text-xs text-[var(--text-soft)]">
                  {session.gradeName ? `${session.gradeName} · ` : ""}
                  {session.streakDays} ngày · {session.totalXp.toLocaleString("vi-VN")} XP
                </p>
              </div>
            </div>
          ) : null}

          <nav aria-label="Menu cổng di động" className="flex flex-col gap-1.5">
            {PORTAL_NAV_ITEMS.map((item) => {
              const isActive =
                activeHref === item.href ||
                (item.href !== "/dashboard" && activeHref.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={
                    isActive
                      ? "flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--tint-periwinkle)] px-3.5 py-2 text-sm font-bold text-[var(--brand-periwinkle)]"
                      : "flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                  }
                >
                  <span>{item.label}</span>
                  {item.isAi && session?.aiLocked ? (
                    <Badge variant="sun">Đang khóa</Badge>
                  ) : null}
                </Link>
              );
            })}
            <Link
              href="/account"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
            >
              Tài khoản &amp; Quyền riêng tư
            </Link>
            <Link
              href="/help"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
            >
              Trung tâm trợ giúp
            </Link>
            <Link
              href="/privacy"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[44px] items-center rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
            >
              Chính sách &amp; An toàn học sinh
            </Link>
            {session?.isTeacher ? (
              <Link
                href="/teacher"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl bg-[var(--tint-mint)] px-3.5 py-2 text-sm font-bold text-[#146C56]"
              >
                Không gian Giáo viên
              </Link>
            ) : null}
            {session?.isAdmin ? (
              <Link
                href={session.adminHomeHref}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-sm font-bold text-[var(--brand-periwinkle)]"
              >
                Khu vực Quản trị
              </Link>
            ) : null}
          </nav>

          {!session ? (
            <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-coral)] px-4 py-2 text-sm font-bold text-white"
              >
                Tạo tài khoản miễn phí
              </Link>
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text-ink)]"
              >
                Đăng nhập
              </Link>
            </div>
          ) : null}
        </div>
      </Drawer>
    </header>
  );
}

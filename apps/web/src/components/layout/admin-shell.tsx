"use client";

import * as React from "react";
import Link from "next/link";
import {
  BarChart3,
  BookOpen,
  DollarSign,
  ExternalLink,
  FlaskConical,
  HelpCircle,
  KeyRound,
  LifeBuoy,
  Menu,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Avatar, Badge, Drawer } from "@learnchemix/ui";
import { LearnChemixBrand } from "./brand-logo";

export type AdminRole =
  | "SUPER_ADMIN"
  | "CONTENT_EDITOR"
  | "SUPPORT_AGENT"
  | "ANALYST";

export type AdminNavSection = "ANALYTICS" | "CONTENT_USERS" | "SYSTEM";

export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
  section: AdminNavSection;
  allowedRoles: readonly AdminRole[];
  readOnlyForRoles?: readonly AdminRole[];
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    id: "analytics",
    label: "Tổng quan phân tích",
    href: "/admin/analytics",
    section: "ANALYTICS",
    allowedRoles: ["SUPER_ADMIN", "ANALYST"],
  },
  {
    id: "revenue",
    label: "Doanh thu & Quảng cáo",
    href: "/admin/revenue",
    section: "ANALYTICS",
    allowedRoles: ["SUPER_ADMIN", "ANALYST"],
    readOnlyForRoles: ["ANALYST"],
  },
  {
    id: "content",
    label: "Quản lý học liệu",
    href: "/admin/content",
    section: "CONTENT_USERS",
    allowedRoles: ["SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT"],
    readOnlyForRoles: ["SUPPORT_AGENT"],
  },
  {
    id: "games",
    label: "Trò chơi & Kịch bản 2D",
    href: "/admin/games",
    section: "CONTENT_USERS",
    allowedRoles: ["SUPER_ADMIN", "CONTENT_EDITOR"],
  },
  {
    id: "question-bank",
    label: "Ngân hàng câu hỏi",
    href: "/admin/question-bank",
    section: "CONTENT_USERS",
    allowedRoles: ["SUPER_ADMIN", "CONTENT_EDITOR"],
  },
  {
    id: "users",
    label: "Quản lý người dùng",
    href: "/admin/users",
    section: "CONTENT_USERS",
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  },
  {
    id: "reports",
    label: "Hỗ trợ & Báo cáo",
    href: "/admin/reports",
    section: "CONTENT_USERS",
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  },
  {
    id: "roles",
    label: "Vai trò & Bảo mật",
    href: "/admin/roles",
    section: "SYSTEM",
    allowedRoles: ["SUPER_ADMIN"],
  },
];

const SECTION_TITLES: Record<AdminNavSection, string> = {
  ANALYTICS: "PHÂN TÍCH & DOANH THU",
  CONTENT_USERS: "QUẢN LÝ NỘI DUNG & USER",
  SYSTEM: "HỆ THỐNG",
};

const SECTION_ORDER: readonly AdminNavSection[] = [
  "ANALYTICS",
  "CONTENT_USERS",
  "SYSTEM",
];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  SUPER_ADMIN: "Super Admin",
  CONTENT_EDITOR: "Biên tập nội dung",
  SUPPORT_AGENT: "Hỗ trợ & Kiểm duyệt",
  ANALYST: "Phân tích dữ liệu",
};

export function getAdminNavItemsForRole(role: AdminRole): AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}

function renderAdminIcon(id: string) {
  const iconClass = "h-4 w-4 shrink-0";
  switch (id) {
    case "analytics":
      return <BarChart3 className={iconClass} aria-hidden="true" />;
    case "content":
      return <BookOpen className={iconClass} aria-hidden="true" />;
    case "games":
      return <FlaskConical className={iconClass} aria-hidden="true" />;
    case "question-bank":
      return <HelpCircle className={iconClass} aria-hidden="true" />;
    case "users":
      return <Users className={iconClass} aria-hidden="true" />;
    case "reports":
      return <LifeBuoy className={iconClass} aria-hidden="true" />;
    case "revenue":
      return <DollarSign className={iconClass} aria-hidden="true" />;
    default:
      return <KeyRound className={iconClass} aria-hidden="true" />;
  }
}

export interface AdminSidebarProps {
  role: AdminRole;
  activeId?: string;
  displayName?: string;
  twoFactorEnabled?: boolean;
  onSelectItem?: (id: string) => void;
}

/**
 * Web/Admin/Sidebar chuẩn Figma (node 99:821):
 * - Brand LearnChemix + badge "ADMIN CONSOLE · BẢO MẬT 2FA"
 * - 3 nhóm phân mục rõ ràng, mục đang chọn nền tím đặc (#5148C9) chữ trắng
 * - Chân sidebar: liên kết "Xem cổng học sinh" + thẻ vàng ấm hiển thị trạng thái 2FA
 */
export function AdminSidebar({
  role,
  activeId,
  displayName = "Quản trị viên",
  twoFactorEnabled = true,
  onSelectItem,
}: AdminSidebarProps) {
  const visibleItems = getAdminNavItemsForRole(role);

  return (
    <nav
      aria-label="Điều hướng quản trị"
      className="flex h-full flex-col justify-between gap-4 p-4"
    >
      <div className="space-y-4">
        <div className="space-y-2 px-1">
          <Link href="/" aria-label="LearnChemix">
            <LearnChemixBrand variant="light" size="sm" />
          </Link>
          <span className="inline-flex w-fit items-center rounded-full bg-[var(--tint-periwinkle)] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-[var(--brand-periwinkle)]">
            ADMIN CONSOLE · BẢO MẬT 2FA
          </span>
        </div>

        <div className="space-y-4">
          {SECTION_ORDER.map((sectionKey) => {
            const sectionItems = visibleItems.filter(
              (item) => item.section === sectionKey,
            );
            if (sectionItems.length === 0) return null;
            return (
              <div key={sectionKey} className="space-y-1">
                <p className="px-2.5 text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--text-soft)]">
                  {SECTION_TITLES[sectionKey]}
                </p>
                <ul className="flex flex-col gap-1">
                  {sectionItems.map((item) => {
                    const isActive = item.id === activeId;
                    const isReadOnly =
                      item.readOnlyForRoles?.includes(role) ?? false;
                    return (
                      <li key={item.id}>
                        <a
                          href={item.href}
                          onClick={(event) => {
                            if (onSelectItem) {
                              event.preventDefault();
                              onSelectItem(item.id);
                            }
                          }}
                          aria-current={isActive ? "page" : undefined}
                          className={
                            isActive
                              ? "flex min-h-[44px] items-center justify-between gap-2 rounded-xl bg-[var(--brand-periwinkle)] px-3 py-2 text-xs font-bold text-white shadow-xs"
                              : "flex min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-ink)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--brand-periwinkle)]"
                          }
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            {renderAdminIcon(item.id)}
                            <span className="truncate">{item.label}</span>
                          </span>
                          {isReadOnly ? (
                            <span
                              className={
                                isActive
                                  ? "rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white"
                                  : "rounded-md bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-soft)]"
                              }
                            >
                              Xem
                            </span>
                          ) : null}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
        <Link
          href="/dashboard"
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-xs font-bold text-[var(--brand-periwinkle)] transition-colors hover:bg-[var(--tint-periwinkle)]"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Xem cổng học sinh
        </Link>

        <div className="flex items-center gap-2.5 rounded-xl bg-[var(--tint-butter)] p-2.5">
          <Avatar displayName={displayName} size="sm" tone="coral" />
          <div className="min-w-0">
            <p className="truncate text-xs font-extrabold text-[var(--text-ink)]">
              {displayName}
            </p>
            <p className="truncate text-[11px] font-bold text-[var(--state-leaf)]">
              {twoFactorEnabled
                ? `Đã xác minh 2FA · ${ADMIN_ROLE_LABELS[role]}`
                : "Chưa xác minh 2FA"}
            </p>
          </div>
        </div>
      </div>
    </nav>
  );
}

export interface AdminTopbarProps {
  title: string;
  role: AdminRole;
  displayName: string;
  twoFactorEnabled?: boolean;
  onOpenMobileSidebar?: () => void;
}

/**
 * Web/Admin/Topbar chuẩn Figma (node 99:877):
 * Breadcrumb "Admin / <Tiêu đề>" bên trái, trạng thái hệ thống ổn định + 2FA bên phải.
 */
export function AdminTopbar({
  title,
  role,
  displayName,
  twoFactorEnabled = true,
  onOpenMobileSidebar,
}: AdminTopbarProps) {
  return (
    <div className="flex min-h-[64px] flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 sm:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {onOpenMobileSidebar ? (
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Mở menu quản trị"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-canvas)] lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="font-semibold text-[var(--text-soft)]">Admin</span>
          <span className="text-[var(--text-soft)]" aria-hidden="true">
            /
          </span>
          <h2 className="truncate font-extrabold text-[var(--text-ink)]">
            {title}
          </h2>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="hidden items-center gap-1.5 rounded-full bg-[var(--tint-mint)] px-3 py-1 text-xs font-bold text-[#146C56] sm:inline-flex">
          <span
            className="h-2 w-2 rounded-full bg-[var(--state-leaf)]"
            aria-hidden="true"
          />
          Hệ thống ổn định
        </span>
        <Badge variant={twoFactorEnabled ? "mint" : "danger"}>
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {twoFactorEnabled ? "2FA đã bật" : "Thiếu 2FA"}
        </Badge>
        <Badge variant="periwinkle">{ADMIN_ROLE_LABELS[role]}</Badge>
        <Avatar displayName={displayName} size="sm" tone="coral" />
      </div>
    </div>
  );
}

export interface AdminShellProps {
  role: AdminRole;
  displayName: string;
  title: string;
  activeId?: string;
  twoFactorEnabled?: boolean;
  onSelectItem?: (id: string) => void;
  children: React.ReactNode;
}

export function AdminShell({
  role,
  displayName,
  title,
  activeId,
  twoFactorEnabled = true,
  onSelectItem,
  children,
}: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen w-full min-w-0 bg-[var(--bg-canvas)]">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:block">
        <AdminSidebar
          role={role}
          activeId={activeId}
          displayName={displayName}
          twoFactorEnabled={twoFactorEnabled}
          onSelectItem={onSelectItem}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar
          title={title}
          role={role}
          displayName={displayName}
          twoFactorEnabled={twoFactorEnabled}
          onOpenMobileSidebar={() => setMobileOpen(true)}
        />
        <div className="mx-auto w-full max-w-[1200px] min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </div>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="Menu quản trị"
        side="left"
      >
        <AdminSidebar
          role={role}
          activeId={activeId}
          displayName={displayName}
          twoFactorEnabled={twoFactorEnabled}
          onSelectItem={(id) => {
            onSelectItem?.(id);
            setMobileOpen(false);
          }}
        />
      </Drawer>
    </div>
  );
}

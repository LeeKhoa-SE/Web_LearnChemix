"use client";

import * as React from "react";
import {
  BarChart3,
  BookOpen,
  DollarSign,
  FlaskConical,
  HelpCircle,
  KeyRound,
  LifeBuoy,
  Menu,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Avatar, Badge, Drawer } from "@learnchemix/ui";

export type AdminRole =
  | "SUPER_ADMIN"
  | "CONTENT_EDITOR"
  | "SUPPORT_AGENT"
  | "ANALYST";

export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
  allowedRoles: readonly AdminRole[];
  readOnlyForRoles?: readonly AdminRole[];
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    id: "analytics",
    label: "Tổng quan phân tích",
    href: "#admin-analytics",
    allowedRoles: ["SUPER_ADMIN", "ANALYST"],
  },
  {
    id: "content",
    label: "Quản lý học liệu",
    href: "#admin-content",
    allowedRoles: ["SUPER_ADMIN", "CONTENT_EDITOR", "SUPPORT_AGENT"],
    readOnlyForRoles: ["SUPPORT_AGENT"],
  },
  {
    id: "games",
    label: "Trò chơi & Kịch bản 2D",
    href: "#admin-games",
    allowedRoles: ["SUPER_ADMIN", "CONTENT_EDITOR"],
  },
  {
    id: "question-bank",
    label: "Ngân hàng câu hỏi",
    href: "#admin-question-bank",
    allowedRoles: ["SUPER_ADMIN", "CONTENT_EDITOR"],
  },
  {
    id: "users",
    label: "Quản lý người dùng",
    href: "#admin-users",
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  },
  {
    id: "reports",
    label: "Hỗ trợ & Báo cáo",
    href: "#admin-reports",
    allowedRoles: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  },
  {
    id: "revenue",
    label: "Doanh thu & Quảng cáo",
    href: "#admin-revenue",
    allowedRoles: ["SUPER_ADMIN", "ANALYST"],
    readOnlyForRoles: ["ANALYST"],
  },
  {
    id: "roles",
    label: "Vai trò & Bảo mật",
    href: "#admin-roles",
    allowedRoles: ["SUPER_ADMIN"],
  },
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
  onSelectItem?: (id: string) => void;
}

export function AdminSidebar({
  role,
  activeId,
  onSelectItem,
}: AdminSidebarProps) {
  const visibleItems = getAdminNavItemsForRole(role);

  return (
    <nav
      aria-label="Điều hướng quản trị"
      className="flex h-full flex-col gap-2 p-4"
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-2">
        <div>
          <p className="text-sm font-extrabold text-[var(--text-ink)]">
            Admin Console
          </p>
          <p className="text-[11px] font-semibold text-[var(--text-soft)]">
            {ADMIN_ROLE_LABELS[role]}
          </p>
        </div>
        <Badge variant="mint">2FA</Badge>
      </div>

      <ul className="flex flex-col gap-1">
        {visibleItems.map((item) => {
          const isActive = item.id === activeId;
          const isReadOnly = item.readOnlyForRoles?.includes(role) ?? false;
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
                    ? "flex min-h-[44px] items-center justify-between gap-2 rounded-xl bg-[var(--tint-periwinkle)] px-3 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
                    : "flex min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
                }
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {renderAdminIcon(item.id)}
                  <span className="truncate">{item.label}</span>
                </span>
                {isReadOnly ? (
                  <span className="rounded-md bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-soft)]">
                    Xem
                  </span>
                ) : null}
              </a>
            </li>
          );
        })}
      </ul>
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
        <h3 className="truncate text-base font-extrabold text-[var(--text-ink)]">
          {title}
        </h3>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={twoFactorEnabled ? "mint" : "danger"}>
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {twoFactorEnabled ? "2FA đã bật" : "Thiếu 2FA"}
        </Badge>
        <Badge variant="periwinkle">{ADMIN_ROLE_LABELS[role]}</Badge>
        <Avatar displayName={displayName} size="sm" tone="periwinkle" />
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
    <div className="flex w-full min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] shadow-[var(--shadow-card)]">
      <aside className="hidden w-[248px] shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:block">
        <AdminSidebar
          role={role}
          activeId={activeId}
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
        <div className="min-w-0 flex-1 p-4 sm:p-6">{children}</div>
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
          onSelectItem={(id) => {
            onSelectItem?.(id);
            setMobileOpen(false);
          }}
        />
      </Drawer>
    </div>
  );
}

"use client";

import * as React from "react";
import {
  Beaker,
  Flame,
  GraduationCap,
  Lock,
  Menu,
  Sparkles,
} from "lucide-react";
import { Avatar, Badge, Button, Drawer } from "@learnchemix/ui";

export type PortalMode = "student" | "teacher";

export interface PortalNavItem {
  id: string;
  label: string;
  href: string;
  locked?: boolean;
}

const STUDENT_ITEMS: readonly PortalNavItem[] = [
  { id: "dashboard", label: "Tổng quan", href: "#dashboard" },
  { id: "lessons", label: "Bài học", href: "#lessons" },
  { id: "experiments", label: "Thí nghiệm", href: "#experiments" },
  { id: "games", label: "Trò chơi", href: "#games" },
  { id: "quizzes", label: "Bộ Quiz", href: "#quizzes" },
  { id: "groups", label: "Nhóm học", href: "#groups" },
  { id: "leaderboard", label: "Xếp hạng", href: "#leaderboard" },
  { id: "ai-tutor", label: "Trợ lý AI", href: "#ai-tutor" },
];

const TEACHER_ITEMS: readonly PortalNavItem[] = [
  { id: "teacher-home", label: "Không gian GV", href: "#teacher" },
  { id: "teacher-lessons", label: "Học liệu & Giáo án", href: "#lessons" },
  { id: "teacher-quizzes", label: "Bộ Quiz", href: "#quizzes" },
  { id: "teacher-assign", label: "Giao bài", href: "#assign" },
  { id: "teacher-classes", label: "Lớp học", href: "#classes" },
];

export interface PortalNavbarProps {
  mode: PortalMode;
  displayName: string;
  activeId?: string;
  xpTotal?: number;
  streakDays?: number;
  aiLocked?: boolean;
  onTogglePreviewStudent?: () => void;
}

export function PortalNavbar({
  mode,
  displayName,
  activeId = mode === "student" ? "dashboard" : "teacher-home",
  xpTotal = 1240,
  streakDays = 6,
  aiLocked = false,
  onTogglePreviewStudent,
}: PortalNavbarProps) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const items = React.useMemo(() => {
    const base = mode === "teacher" ? TEACHER_ITEMS : STUDENT_ITEMS;
    return base.map((item) =>
      item.id === "ai-tutor" ? { ...item, locked: aiLocked } : item,
    );
  }, [mode, aiLocked]);

  return (
    <div className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
      <div className="flex min-h-[68px] items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={
              mode === "teacher"
                ? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-mint)] text-[var(--brand-mint)]"
                : "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]"
            }
          >
            {mode === "teacher" ? (
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Beaker className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-[var(--text-ink)]">
              LearnChemix Portal
            </p>
            <p className="truncate text-[11px] font-semibold text-[var(--text-soft)]">
              {mode === "teacher" ? "Chế độ Giáo viên" : "Học sinh lớp 8–12"}
            </p>
          </div>
        </div>

        <nav
          aria-label={
            mode === "teacher" ? "Điều hướng giáo viên" : "Điều hướng học sinh"
          }
          className="hidden flex-wrap items-center gap-1 xl:flex"
        >
          {items.map((item) => {
            const isActive = item.id === activeId;
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? mode === "teacher"
                      ? "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--tint-mint)] px-3 py-2 text-xs font-bold text-[var(--brand-mint)]"
                      : "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--tint-periwinkle)] px-3 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
                    : "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
                }
              >
                <span>{item.label}</span>
                {item.locked ? (
                  <Lock
                    className="h-3.5 w-3.5 text-[#9A6300]"
                    aria-label="Đang khóa khi làm bài"
                  />
                ) : null}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {mode === "student" ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Badge variant="coral">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                {streakDays} ngày
              </Badge>
              <Badge variant="periwinkle">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {xpTotal.toLocaleString("vi-VN")} XP
              </Badge>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Badge variant="mint">GV đã xác minh</Badge>
              {onTogglePreviewStudent ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={onTogglePreviewStudent}
                >
                  Góc nhìn HS
                </Button>
              ) : null}
            </div>
          )}

          <Avatar
            displayName={displayName}
            size="sm"
            tone={mode === "teacher" ? "mint" : "periwinkle"}
          />

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Mở menu cổng học tập"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-canvas)] xl:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title={mode === "teacher" ? "Menu Giáo viên" : "Menu Học sinh"}
        side="right"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-xl bg-[var(--bg-canvas)] p-3">
            <Avatar
              displayName={displayName}
              size="md"
              tone={mode === "teacher" ? "mint" : "periwinkle"}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-ink)]">
                {displayName}
              </p>
              <p className="text-xs text-[var(--text-soft)]">
                {mode === "teacher"
                  ? "Giáo viên đã xác minh"
                  : `${xpTotal.toLocaleString("vi-VN")} XP · Chuỗi ${streakDays} ngày`}
              </p>
            </div>
          </div>

          <nav className="flex flex-col gap-1.5" aria-label="Menu cổng di động">
            {items.map((item) => (
              <a
                key={item.id}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
              >
                <span>{item.label}</span>
                {item.locked ? (
                  <Badge variant="sun">Khóa khi thi</Badge>
                ) : null}
              </a>
            ))}
          </nav>
        </div>
      </Drawer>
    </div>
  );
}

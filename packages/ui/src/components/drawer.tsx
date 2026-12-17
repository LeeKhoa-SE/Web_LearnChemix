"use client";

import * as React from "react";
import { cn } from "../utils";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: "left" | "right" | "center";
  children: React.ReactNode;
  className?: string;
}

export function Drawer({
  open,
  onClose,
  title,
  side = "right",
  children,
  className,
}: DrawerProps) {
  React.useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#302C47]/45 backdrop-blur-[1px]"
      />
      <div
        className={cn(
          "relative z-10 flex max-h-full flex-col bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]",
          side === "left" &&
            "mr-auto h-full w-[min(320px,88vw)] border-r border-[var(--border-subtle)]",
          side === "right" &&
            "ml-auto h-full w-[min(340px,88vw)] border-l border-[var(--border-subtle)]",
          side === "center" &&
            "m-auto w-[min(520px,calc(100vw-2rem))] rounded-2xl border border-[var(--border-subtle)]",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <h2 className="text-base font-extrabold text-[var(--text-ink)]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl text-sm font-bold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

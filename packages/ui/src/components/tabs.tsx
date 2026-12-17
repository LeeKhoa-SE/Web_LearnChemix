"use client";

import * as React from "react";
import { cn } from "../utils";

export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
  disabled?: boolean;
  content: React.ReactNode;
}

export interface TabsProps {
  items: readonly TabItem[];
  defaultTabId?: string;
  activeTabId?: string;
  onTabChange?: (tabId: string) => void;
  ariaLabel?: string;
  className?: string;
}

export function Tabs({
  items,
  defaultTabId,
  activeTabId,
  onTabChange,
  ariaLabel = "Các mục nội dung",
  className,
}: TabsProps) {
  const firstEnabledId =
    defaultTabId ?? items.find((item) => !item.disabled)?.id ?? items[0]?.id ?? "";
  const [internalActive, setInternalActive] = React.useState(firstEnabledId);
  const currentId = activeTabId ?? internalActive;

  const handleSelect = (id: string) => {
    if (activeTabId === undefined) {
      setInternalActive(id);
    }
    onTabChange?.(id);
  };

  const activeItem = items.find((item) => item.id === currentId) ?? items[0];

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5"
      >
        {items.map((item) => {
          const isSelected = item.id === activeItem?.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={isSelected}
              aria-controls={`tabpanel-${item.id}`}
              disabled={item.disabled}
              onClick={() => handleSelect(item.id)}
              className={cn(
                "inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)] disabled:cursor-not-allowed disabled:opacity-50",
                isSelected
                  ? "bg-[var(--bg-surface)] text-[var(--brand-periwinkle)] shadow-xs"
                  : "text-[var(--text-soft)] hover:text-[var(--text-ink)]",
              )}
            >
              <span>{item.label}</span>
              {item.badge !== undefined ? (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-bold",
                    isSelected
                      ? "bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]"
                      : "bg-[var(--bg-surface)] text-[var(--text-soft)]",
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeItem ? (
        <div
          role="tabpanel"
          id={`tabpanel-${activeItem.id}`}
          aria-labelledby={`tab-${activeItem.id}`}
        >
          {activeItem.content}
        </div>
      ) : null}
    </div>
  );
}

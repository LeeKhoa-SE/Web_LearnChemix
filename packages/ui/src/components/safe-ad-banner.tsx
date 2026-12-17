import * as React from "react";
import { type AllowedAdSlot } from "../tokens";
import { cn } from "../utils";

export interface SafeAdBannerProps {
  /**
   * Chỉ chấp nhận đúng 3 slot hợp lệ theo QD-23.
   * Tuyệt đối không đặt bên trong bài học chi tiết, thí nghiệm 2D, phòng chơi game hoặc bài Quiz.
   */
  slot: AllowedAdSlot;
  sponsorName: string;
  headline: string;
  description?: string;
  ctaLabel?: string;
  href?: string;
  /** Người dùng gói Premium không bao giờ thấy quảng cáo */
  isPremiumUser?: boolean;
  className?: string;
}

const SLOT_LABELS: Record<AllowedAdSlot, string> = {
  LESSON_LIBRARY_BOTTOM: "Thư viện bài học",
  EXPERIMENT_LIBRARY_BOTTOM: "Thư viện thí nghiệm",
  GAME_HUB_BOTTOM: "Sảnh trò chơi",
};

export function SafeAdBanner({
  slot,
  sponsorName,
  headline,
  description,
  ctaLabel = "Tìm hiểu thêm",
  href,
  isPremiumUser = false,
  className,
}: SafeAdBannerProps) {
  if (isPremiumUser) {
    return null;
  }

  const safeHref =
    href && href.startsWith("https://") ? href : undefined;

  return (
    <aside
      aria-label={`Tài trợ giáo dục tại ${SLOT_LABELS[slot]}`}
      data-ad-slot={slot}
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-surface)] px-5 py-4 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--tint-butter)] px-2.5 py-0.5 text-[11px] font-bold text-[#9A6300]">
            Tài trợ giáo dục · An toàn lứa tuổi
          </span>
          <span className="text-xs font-semibold text-[var(--text-soft)]">
            {sponsorName}
          </span>
        </div>
        <p className="text-sm font-bold text-[var(--text-ink)]">{headline}</p>
        {description ? (
          <p className="text-xs text-[var(--text-soft)]">{description}</p>
        ) : null}
      </div>

      {safeHref ? (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-bold text-[var(--text-ink)] transition-colors hover:bg-[var(--tint-periwinkle)] hover:text-[var(--brand-periwinkle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
        >
          {ctaLabel}
        </a>
      ) : null}
    </aside>
  );
}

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

/**
 * Web/AdBanner/Safe chuẩn Figma (node 99:895):
 * - Nền vàng bơ ấm (#FFF1C8 / --tint-butter), nhãn trắng "TÀI TRỢ GIÁO DỤC", nút trắng chữ periwinkle.
 * - Tự ẩn hoàn toàn khi isPremiumUser = true; chỉ cho phép liên kết https://.
 */
export function SafeAdBanner({
  slot,
  sponsorName,
  headline,
  description,
  ctaLabel = "Tìm hiểu thêm →",
  href,
  isPremiumUser = false,
  className,
}: SafeAdBannerProps) {
  if (isPremiumUser) {
    return null;
  }

  const safeHref = href && href.startsWith("https://") ? href : undefined;

  return (
    <aside
      aria-label={`Tài trợ giáo dục tại ${SLOT_LABELS[slot]}`}
      data-ad-slot={slot}
      className={cn(
        "flex flex-col gap-3 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--tint-butter)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3.5">
        <span className="inline-flex w-fit shrink-0 items-center rounded-[6px] bg-[var(--bg-surface)] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-soft)]">
          Tài trợ giáo dục
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-bold leading-snug text-[var(--text-ink)]">
            {headline}
            {sponsorName ? (
              <span className="ml-1.5 text-xs font-semibold text-[var(--text-soft)]">
                · {sponsorName}
              </span>
            ) : null}
          </p>
          {description ? (
            <p className="text-xs leading-relaxed text-[var(--text-soft)]">
              {description}
            </p>
          ) : null}
        </div>
      </div>

      {safeHref ? (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-bold text-[var(--brand-periwinkle)] transition-colors hover:bg-[var(--tint-periwinkle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
        >
          {ctaLabel}
        </a>
      ) : null}
    </aside>
  );
}

import * as React from "react";
import { cn } from "../utils";

export interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  max?: number;
  label?: string;
  tone?: "periwinkle" | "mint" | "coral" | "sun";
  showValue?: boolean;
  /** Hiển thị thanh mảnh cùng hàng với phần trăm bên phải giống thẻ Figma W02 / W07 */
  inlineValue?: boolean;
}

const TONE_CLASSES: Record<NonNullable<ProgressBarProps["tone"]>, string> = {
  periwinkle: "bg-[var(--brand-periwinkle)]",
  mint: "bg-[var(--brand-mint)]",
  coral: "bg-[var(--brand-coral)]",
  sun: "bg-[var(--state-sun)]",
};

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = "mint",
  showValue = false,
  inlineValue = false,
  className,
  ...props
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(Math.max(value, 0), safeMax);
  const percent = Math.round((clamped / safeMax) * 100);

  if (inlineValue) {
    return (
      <div className={cn("flex items-center gap-3", className)} {...props}>
        <div
          role="progressbar"
          aria-label={label ?? "Tiến độ"}
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={safeMax}
          className="h-1.5 w-full flex-1 overflow-hidden rounded-full bg-[#EFEAE1]"
        >
          <div
            className={cn(
              "h-full rounded-full transition-all duration-300",
              TONE_CLASSES[tone],
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
        {showValue ? (
          <span className="shrink-0 text-xs font-bold text-[var(--text-ink)]">
            {percent}%
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)} {...props}>
      {label || showValue ? (
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          {label ? (
            <span className="text-[var(--text-ink)]">{label}</span>
          ) : (
            <span />
          )}
          {showValue ? (
            <span className="font-bold text-[var(--text-ink)]">{percent}%</span>
          ) : null}
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-label={label ?? "Tiến độ"}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFEAE1]"
      >
        <div
          className={cn(
            "h-full rounded-full transition-all duration-300",
            TONE_CLASSES[tone],
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

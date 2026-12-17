import * as React from "react";
import { cn } from "../utils";

export interface AvatarProps extends React.HTMLAttributes<HTMLSpanElement> {
  displayName: string;
  size?: "sm" | "md" | "lg";
  tone?: "periwinkle" | "mint" | "coral" | "sun";
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-14 w-14 text-base",
};

const TONE_CLASSES: Record<NonNullable<AvatarProps["tone"]>, string> = {
  periwinkle: "bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]",
  mint: "bg-[var(--tint-mint)] text-[var(--brand-mint)]",
  coral: "bg-[var(--tint-peach)] text-[#B83B24]",
  sun: "bg-[var(--tint-butter)] text-[#9A6300]",
};

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "LC";
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  const first = parts[0]![0] ?? "";
  const last = parts[parts.length - 1]![0] ?? "";
  return `${first}${last}`.toUpperCase();
}

export function Avatar({
  displayName,
  size = "md",
  tone = "periwinkle",
  className,
  ...props
}: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={`Ảnh đại diện ${displayName}`}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-extrabold select-none",
        SIZE_CLASSES[size],
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      {getInitials(displayName)}
    </span>
  );
}

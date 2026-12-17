import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap",
  {
    variants: {
      variant: {
        periwinkle:
          "bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]",
        mint: "bg-[var(--tint-mint)] text-[var(--state-leaf)]",
        sun: "bg-[var(--tint-butter)] text-[#9A6300]",
        coral: "bg-[var(--tint-peach)] text-[#B83B24]",
        danger: "bg-[var(--tint-danger)] text-[var(--state-danger)]",
        neutral:
          "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-soft)]",
      },
    },
    defaultVariants: {
      variant: "periwinkle",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../utils";

export const alertVariants = cva(
  "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
  {
    variants: {
      variant: {
        info: "border-[var(--border-subtle)] bg-[var(--tint-periwinkle)] text-[var(--text-ink)]",
        success:
          "border-[var(--state-leaf)]/30 bg-[var(--tint-mint)] text-[var(--text-ink)]",
        warning:
          "border-[var(--state-sun)]/40 bg-[var(--tint-butter)] text-[var(--text-ink)]",
        danger:
          "border-[var(--state-danger)]/30 bg-[var(--tint-danger)] text-[var(--state-danger)]",
      },
    },
    defaultVariants: {
      variant: "info",
    },
  },
);

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
  icon?: React.ReactNode;
}

export function Alert({
  className,
  variant,
  title,
  icon,
  children,
  ...props
}: AlertProps) {
  return (
    <div
      role={variant === "danger" || variant === "warning" ? "alert" : "status"}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      {icon ? <span className="mt-0.5 shrink-0">{icon}</span> : null}
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-bold leading-snug">{title}</p> : null}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

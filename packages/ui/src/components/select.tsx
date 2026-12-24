import * as React from "react";
import { cn } from "../utils";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, hasError = false, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex min-h-[44px] w-full min-w-0 max-w-full rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--brand-periwinkle)] disabled:cursor-not-allowed disabled:bg-[var(--bg-canvas)] disabled:opacity-60",
          hasError
            ? "border-[var(--state-danger)] focus-visible:outline-[var(--state-danger)]"
            : "border-[var(--border-subtle)]",
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );
  },
);

Select.displayName = "Select";

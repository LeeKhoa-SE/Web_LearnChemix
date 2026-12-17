import * as React from "react";
import { cn } from "../utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, hasError = false, ...props }, ref) => {
    return (
      <input
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex min-h-[44px] w-full rounded-xl border bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-ink)] placeholder:text-[var(--text-soft)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--brand-periwinkle)] disabled:cursor-not-allowed disabled:bg-[var(--bg-canvas)] disabled:opacity-60",
          hasError
            ? "border-[var(--state-danger)] focus-visible:outline-[var(--state-danger)]"
            : "border-[var(--border-subtle)]",
          className,
        )}
        {...props}
      />
    );
  },
);

Input.displayName = "Input";

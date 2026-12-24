import * as React from "react";
import { cn } from "../utils";

export interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}

export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  className,
  children,
}: FormFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className="text-sm font-semibold text-[var(--text-ink)]"
      >
        {label}
        {required ? (
          <span
            className="ml-1 text-[var(--state-danger)]"
            aria-hidden="true"
          >
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-semibold text-[var(--state-danger)]"
        >
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-[var(--text-soft)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

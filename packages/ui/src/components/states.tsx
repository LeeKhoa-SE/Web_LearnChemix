import * as React from "react";
import { cn } from "../utils";
import { Button } from "./button";

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "animate-pulse rounded-xl bg-[var(--border-subtle)]/75",
        className,
      )}
      {...props}
    />
  );
}

export interface LoadingStateProps {
  title?: string;
  description?: string;
  rows?: number;
  className?: string;
}

export function LoadingState({
  title = "Đang tải dữ liệu...",
  description = "Vui lòng chờ trong giây lát.",
  rows = 3,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn(
        "flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-[var(--brand-periwinkle)] border-t-transparent"
        />
        <div>
          <p className="text-sm font-bold text-[var(--text-ink)]">{title}</p>
          <p className="text-xs text-[var(--text-soft)]">{description}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton
            key={index}
            className={index === rows - 1 ? "h-4 w-2/3" : "h-4 w-full"}
          />
        ))}
      </div>
    </div>
  );
}

export interface StateCardBaseProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: StateCardBaseProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-10 text-center",
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]">
          {icon}
        </span>
      ) : null}
      <div className="max-w-md space-y-1">
        <h3 className="text-base font-bold text-[var(--text-ink)]">{title}</h3>
        <p className="text-sm text-[var(--text-soft)]">{description}</p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export interface ErrorStateProps extends StateCardBaseProps {
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = "Không thể tải nội dung",
  description,
  icon,
  action,
  onRetry,
  retryLabel = "Thử tải lại",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--state-danger)]/30 bg-[var(--bg-surface)] px-6 py-8 text-center",
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tint-danger)] text-[var(--state-danger)]">
          {icon}
        </span>
      ) : null}
      <div className="max-w-md space-y-1">
        <h3 className="text-base font-bold text-[var(--text-ink)]">{title}</h3>
        <p className="text-sm text-[var(--text-soft)]">{description}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        {onRetry ? (
          <Button variant="primary" onClick={onRetry}>
            {retryLabel}
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  );
}

export function ForbiddenState({
  title = "Bạn không có quyền truy cập",
  description,
  icon,
  action,
  className,
}: StateCardBaseProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-surface)] px-6 py-8 text-center",
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tint-peach)] text-[#B83B24]">
          {icon}
        </span>
      ) : null}
      <div className="max-w-md space-y-1">
        <h3 className="text-base font-bold text-[var(--text-ink)]">{title}</h3>
        <p className="text-sm text-[var(--text-soft)]">{description}</p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export interface LockedStateProps extends StateCardBaseProps {
  reasonLabel?: string;
}

export function LockedState({
  title,
  description,
  reasonLabel = "Đang khóa",
  icon,
  action,
  className,
}: LockedStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--tint-butter)]/40 px-6 py-8 text-center",
        className,
      )}
    >
      {icon ? (
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tint-butter)] text-[#9A6300]">
          {icon}
        </span>
      ) : null}
      <span className="rounded-full bg-[var(--tint-butter)] px-3 py-1 text-xs font-bold text-[#9A6300]">
        {reasonLabel}
      </span>
      <div className="max-w-md space-y-1">
        <h3 className="text-base font-bold text-[var(--text-ink)]">{title}</h3>
        <p className="text-sm text-[var(--text-soft)]">{description}</p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

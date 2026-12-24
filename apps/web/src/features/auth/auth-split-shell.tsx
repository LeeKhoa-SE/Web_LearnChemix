import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";

const AUTH_HIGHLIGHTS = [
  "Học Hóa theo chương trình THCS và THPT (Lớp 8–12)",
  "Quan sát thí nghiệm 2D từng bước & video thực tế YouTube",
  "Ôn bài qua trò chơi kéo-thả, tích lũy XP và bảng xếp hạng",
  "Học cùng nhóm bạn bè và hỏi Trợ lý Hóa học AI có kiểm soát",
] as const;

export interface AuthSplitShellProps {
  mode: "login" | "register";
  title: string;
  description: string;
  children: React.ReactNode;
}

/**
 * Khung 2 cột chuẩn Figma W00b (100:897) & W23 (100:977):
 * - Cột trái nền tím #5148C9 với nhãn vàng bơ & 4 lợi ích nổi bật.
 * - Cột phải nền trắng với tiêu đề #5148C9 và nút chuyển nhanh Đăng nhập / Tạo tài khoản mới.
 */
export function AuthSplitShell({
  mode,
  title,
  description,
  children,
}: AuthSplitShellProps) {
  return (
    <div className="mx-auto grid w-full max-w-[1040px] grid-cols-1 overflow-hidden rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] lg:grid-cols-12">
      <div className="flex flex-col justify-between gap-6 bg-[var(--brand-periwinkle)] p-7 text-white sm:p-9 lg:col-span-5">
        <div className="space-y-5">
          <span className="inline-flex w-fit items-center rounded-full bg-[var(--tint-butter)] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-ink)]">
            Dành cho học sinh THCS &amp; THPT
          </span>
          <div className="space-y-2.5">
            <h2 className="font-[family-name:var(--font-heading)] text-3xl font-extrabold leading-tight sm:text-[34px]">
              Khám phá Hóa học theo cách thật vui!
            </h2>
            <p className="text-sm leading-relaxed text-white/85">
              Bài tương tác · Thí nghiệm 2D · Trò chơi ôn tập · Nhóm học trực
              tuyến chuẩn GDPT 2018.
            </p>
          </div>

          <ul className="space-y-2.5 pt-1">
            {AUTH_HIGHLIGHTS.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 rounded-xl bg-white/12 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-white/95"
              >
                <Check
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-mint)]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-[11px] leading-relaxed text-white/70">
          Bảo vệ dữ liệu học sinh dưới 16 tuổi (QD-08) · Không quảng cáo trong
          giờ học, thí nghiệm hay bài kiểm tra.
        </p>
      </div>

      <div className="space-y-5 p-6 sm:p-9 lg:col-span-7">
        <div className="space-y-1.5">
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-extrabold tracking-tight text-[var(--brand-periwinkle)] sm:text-[28px]">
            {title}
          </h1>
          <p className="text-sm text-[var(--text-soft)]">{description}</p>
        </div>

        <div
          className="inline-flex rounded-full bg-[var(--bg-canvas)] p-1"
          role="navigation"
          aria-label="Chuyển đổi Đăng nhập và Tạo tài khoản"
        >
          <Link
            href="/login"
            aria-current={mode === "login" ? "page" : undefined}
            className={
              mode === "login"
                ? "inline-flex min-h-[38px] items-center rounded-full bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-extrabold text-[var(--brand-periwinkle)] shadow-xs"
                : "inline-flex min-h-[38px] items-center rounded-full px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
            }
          >
            Đăng nhập
          </Link>
          <Link
            href="/register"
            aria-current={mode === "register" ? "page" : undefined}
            className={
              mode === "register"
                ? "inline-flex min-h-[38px] items-center rounded-full bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-extrabold text-[var(--brand-periwinkle)] shadow-xs"
                : "inline-flex min-h-[38px] items-center rounded-full px-4 py-1.5 text-xs font-bold text-[var(--text-soft)] hover:text-[var(--text-ink)]"
            }
          >
            Tạo tài khoản mới
          </Link>
        </div>

        {children}
      </div>
    </div>
  );
}

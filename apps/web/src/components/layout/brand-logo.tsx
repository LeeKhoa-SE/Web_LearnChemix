import * as React from "react";
import Image from "next/image";

export interface LearnChemixBrandProps {
  /** light: chữ #5148C9 trên nền sáng · dark: chữ trắng trên footer tối */
  variant?: "light" | "dark";
  /** Hiển thị nhãn xanh lá GV kế bên logo ở chế độ Giáo viên */
  teacherBadge?: boolean;
  size?: "sm" | "md";
}

/**
 * Biểu tượng & chữ thương hiệu LearnChemix đồng bộ từ Figma WebUI (node 99:700).
 * Ảnh /images/learnchemix-logo.png được tải trực tiếp từ Figma.
 */
export function LearnChemixBrand({
  variant = "light",
  teacherBadge = false,
  size = "md",
}: LearnChemixBrandProps) {
  const iconSize = size === "sm" ? 34 : 40;
  return (
    <span className="inline-flex shrink-0 items-center gap-2.5">
      <Image
        src="/images/learnchemix-logo.png"
        alt=""
        width={iconSize}
        height={iconSize}
        priority
        className={
          size === "sm"
            ? "h-[34px] w-[34px] shrink-0 rounded-[9px] object-contain"
            : "h-[40px] w-[40px] shrink-0 rounded-[11px] object-contain"
        }
      />
      <span
        className={
          variant === "dark"
            ? "font-[family-name:var(--font-heading)] text-[22px] font-bold leading-none tracking-tight text-white"
            : size === "sm"
              ? "font-[family-name:var(--font-heading)] text-[21px] font-bold leading-none tracking-tight text-[var(--brand-periwinkle)]"
              : "font-[family-name:var(--font-heading)] text-[24px] font-bold leading-none tracking-tight text-[var(--brand-periwinkle)]"
        }
      >
        LearnChemix
      </span>
      {teacherBadge ? (
        <span className="rounded-md bg-[var(--tint-mint)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--brand-mint)]">
          GV
        </span>
      ) : null}
    </span>
  );
}

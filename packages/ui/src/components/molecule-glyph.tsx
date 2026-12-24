import * as React from "react";
import { cn } from "../utils";

export type MoleculeVariant = "h2o" | "co2" | "nacl" | "nh3";

export interface MoleculeGlyphProps {
  variant?: MoleculeVariant;
  className?: string;
}

/**
 * Minh họa phân tử tối giản dùng ở góc phải các thẻ bài học / chuyên đề
 * theo phong cách Figma WebUI (W00, W01, W02).
 */
export function MoleculeGlyph({
  variant = "h2o",
  className,
}: MoleculeGlyphProps) {
  if (variant === "co2") {
    return (
      <svg
        viewBox="0 0 64 28"
        width={48}
        height={21}
        aria-hidden="true"
        className={cn("shrink-0", className)}
      >
        <line x1="14" y1="12" x2="32" y2="12" stroke="#9EA6BA" strokeWidth="2.2" />
        <line x1="14" y1="16" x2="32" y2="16" stroke="#9EA6BA" strokeWidth="2.2" />
        <line x1="32" y1="12" x2="50" y2="12" stroke="#9EA6BA" strokeWidth="2.2" />
        <line x1="32" y1="16" x2="50" y2="16" stroke="#9EA6BA" strokeWidth="2.2" />
        <circle cx="12" cy="14" r="6" fill="#FF765E" />
        <circle cx="10.2" cy="12" r="1.8" fill="#FFC5BA" />
        <circle cx="32" cy="14" r="7" fill="#302C47" />
        <circle cx="29.8" cy="11.8" r="2" fill="#766F89" />
        <circle cx="52" cy="14" r="6" fill="#FF765E" />
        <circle cx="50.2" cy="12" r="1.8" fill="#FFC5BA" />
      </svg>
    );
  }

  if (variant === "nacl") {
    return (
      <svg
        viewBox="0 0 64 28"
        width={48}
        height={21}
        aria-hidden="true"
        className={cn("shrink-0", className)}
      >
        <line x1="18" y1="15" x2="46" y2="13" stroke="#B4BCCF" strokeWidth="3" strokeLinecap="round" />
        <circle cx="17" cy="15" r="7.5" fill="#5148C9" />
        <circle cx="14.5" cy="12.5" r="2.2" fill="#A9A3F0" />
        <circle cx="47" cy="13" r="8" fill="#22B99A" />
        <circle cx="44.5" cy="10.5" r="2.4" fill="#9BF0DD" />
      </svg>
    );
  }

  if (variant === "nh3") {
    return (
      <svg
        viewBox="0 0 64 32"
        width={48}
        height={24}
        aria-hidden="true"
        className={cn("shrink-0", className)}
      >
        <line x1="32" y1="12" x2="14" y2="22" stroke="#B4BCCF" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="32" y1="12" x2="50" y2="22" stroke="#B4BCCF" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="32" y1="12" x2="32" y2="26" stroke="#B4BCCF" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="32" cy="11" r="7" fill="#5148C9" />
        <circle cx="29.8" cy="8.8" r="2" fill="#ABA6F2" />
        <circle cx="14" cy="22" r="4.5" fill="#D5DBE8" />
        <circle cx="50" cy="22" r="4.5" fill="#D5DBE8" />
        <circle cx="32" cy="26" r="4.5" fill="#D5DBE8" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 64 30"
      width={48}
      height={22}
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <line x1="32" y1="17" x2="14" y2="11" stroke="#B4BCCF" strokeWidth="2.8" strokeLinecap="round" />
      <line x1="32" y1="17" x2="50" y2="11" stroke="#B4BCCF" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="13" cy="11" r="4.8" fill="#D5DBE8" />
      <circle cx="51" cy="11" r="4.8" fill="#D5DBE8" />
      <circle cx="32" cy="17" r="7.2" fill="#FF765E" />
      <circle cx="29.6" cy="14.5" r="2.2" fill="#FFC5BA" />
    </svg>
  );
}

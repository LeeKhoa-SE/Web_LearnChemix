"use client";

import * as React from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import "katex/contrib/mhchem";
import { cn } from "../utils";

export interface ChemFormulaProps {
  /**
   * Công thức hoặc phương trình Hóa học dạng chuẩn (VD: "2H2 + O2 -> 2H2O")
   * hoặc biểu thức LaTeX/mhchem (VD: "\\ce{2H2 + O2 ->[t^\\circ] 2H2O}").
   */
  expression: string;
  /** Nếu true, biểu thức đã chứa lệnh LaTeX/mhchem hoàn chỉnh; mặc định tự bọc trong \ce{...}. */
  rawLatex?: boolean;
  displayMode?: boolean;
  className?: string;
}

/**
 * Component duy nhất trong toàn hệ thống hiển thị công thức & phương trình Hóa học
 * bằng KaTeX + mhchem (theo .agents/rules/20-frontend-nextjs.md).
 * Dùng katex.render(..., { trust: false }) — không dùng dangerouslySetInnerHTML.
 */
export function ChemFormula({
  expression,
  rawLatex = false,
  displayMode = false,
  className,
}: ChemFormulaProps) {
  const containerRef = React.useRef<HTMLSpanElement | null>(null);

  const normalizedTex = React.useMemo(() => {
    const trimmed = expression.trim();
    if (!trimmed) {
      return "";
    }
    if (rawLatex || trimmed.includes("\\ce{")) {
      return trimmed;
    }
    return `\\ce{${trimmed}}`;
  }, [expression, rawLatex]);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    if (!normalizedTex) {
      el.textContent = "";
      return;
    }
    try {
      katex.render(normalizedTex, el, {
        displayMode,
        throwOnError: false,
        trust: false,
        strict: "ignore",
      });
    } catch {
      el.textContent = expression;
    }
  }, [normalizedTex, displayMode, expression]);

  return (
    <span
      ref={containerRef}
      aria-label={expression}
      className={cn(
        displayMode ? "block overflow-x-auto py-1" : "inline-block align-baseline",
        className,
      )}
    >
      {expression}
    </span>
  );
}

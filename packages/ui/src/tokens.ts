/**
 * Bộ token thiết kế nền tảng đồng bộ 100% với Figma `00 — Web Design System & Reusable Components` (99:648).
 */
export const LEARNCHEMIX_TOKENS = {
  colors: {
    brandPeriwinkle: "#5148C9",
    brandCoral: "#FF765E",
    brandMint: "#22B99A",
    bgCanvas: "#F2F4F8",
    bgSurface: "#FFFFFF",
    textInk: "#302C47",
    textSoft: "#766F89",
    borderSubtle: "#E2E6EF",
    borderWarm: "#EDE5D8",
    stateLeaf: "#45B879",
    stateSun: "#F1AD3F",
    stateDanger: "#DC2626",
    tintPeriwinkle: "#EEEAFE",
    tintMint: "#E0F6E8",
    tintButter: "#FFF1C8",
    tintPeach: "#FFEAE1",
    tintDanger: "#FEE2E2",
  },
  typography: {
    headingFont: "Baloo 2",
    bodyFont: "Nunito",
    scale: {
      display: "2.25rem",
      h1: "1.875rem",
      h2: "1.5rem",
      h3: "1.25rem",
      body: "1rem",
      small: "0.875rem",
      caption: "0.75rem",
    },
  },
  radius: {
    sm: "0.5rem",
    md: "0.75rem",
    lg: "1rem",
    xl: "1.25rem",
    full: "9999px",
  },
  spacing: {
    pageGutterMobilePx: 16,
    pageGutterTabletPx: 24,
    pageGutterDesktopPx: 32,
    sectionGapPx: 24,
    cardPaddingPx: 24,
  },
  shadows: {
    card: "0 2px 10px rgba(48, 44, 71, 0.05)",
    elevated: "0 10px 28px rgba(48, 44, 71, 0.1)",
  },
  layout: {
    maxContainerWidthPx: 1200,
    adminSidebarWidthPx: 248,
    navbarHeightPx: 68,
    minTouchTargetPx: 44,
    minMobileViewportPx: 360,
    desktopReferencePx: 1440,
  },
} as const;

export const ALLOWED_AD_SLOTS = [
  "LESSON_LIBRARY_BOTTOM",
  "EXPERIMENT_LIBRARY_BOTTOM",
  "GAME_HUB_BOTTOM",
] as const;

export type AllowedAdSlot = (typeof ALLOWED_AD_SLOTS)[number];

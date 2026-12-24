"use client";

import * as React from "react";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "./supabase-browser";

export interface PortalSessionSummary {
  displayName: string;
  gradeName: string | null;
  totalXp: number;
  streakDays: number;
  aiLocked: boolean;
  isAdmin: boolean;
  adminHomeHref: string;
  isTeacher: boolean;
}

interface BrowserSessionSnapshot {
  ready: boolean;
  accessToken: string | null;
}

// Cache nhẹ trong bộ nhớ trình duyệt để tránh nhấp nháy UI khách khi chuyển trang trong Portal
let lastKnownSession: BrowserSessionSnapshot = {
  ready: false,
  accessToken: null,
};

let portalSummaryCache: {
  token: string;
  summary: PortalSessionSummary;
} | null = null;

export function getCachedPortalSummary(
  token: string,
): PortalSessionSummary | null {
  if (portalSummaryCache && portalSummaryCache.token === token) {
    return portalSummaryCache.summary;
  }
  return null;
}

export function setCachedPortalSummary(
  token: string,
  summary: PortalSessionSummary,
): void {
  portalSummaryCache = { token, summary };
}

export function clearPortalSummaryCache(): void {
  portalSummaryCache = null;
  lastKnownSession = { ready: true, accessToken: null };
}

/**
 * Hook đọc phiên đăng nhập Supabase ở trình duyệt và lắng nghe onAuthStateChange
 * để PublicNavbar, AppPortalNavbar và LandingView luôn đồng bộ tức thì, không nhấp nháy.
 */
export function useBrowserSession(): BrowserSessionSnapshot {
  const configured = isSupabaseConfigured();

  const [snapshot, setSnapshot] = React.useState<BrowserSessionSnapshot>(() => {
    if (!configured) {
      return { ready: true, accessToken: null };
    }
    return lastKnownSession;
  });

  React.useEffect(() => {
    if (!configured) {
      setSnapshot({ ready: true, accessToken: null });
      return;
    }

    let active = true;
    const supabase = getBrowserSupabaseClient();

    const applyToken = (token: string | null) => {
      if (!token) {
        portalSummaryCache = null;
      }
      const next: BrowserSessionSnapshot = { ready: true, accessToken: token };
      lastKnownSession = next;
      if (active) {
        setSnapshot(next);
      }
    };

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        applyToken(data.session?.access_token ?? null);
      })
      .catch(() => {
        applyToken(null);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        applyToken(nextSession?.access_token ?? null);
      },
    );

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [configured]);

  return snapshot;
}

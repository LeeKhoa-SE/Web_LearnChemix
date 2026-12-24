"use client";

import * as React from "react";
import type { AdSlotCode, ServedAdBannerDto } from "@learnchemix/api-contracts";
import { SafeAdBanner } from "@learnchemix/ui";
import {
  fetchServedAdPlacement,
  recordAdEvent,
} from "@/lib/api-client/ads-analytics";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export interface DynamicSafeAdBannerProps {
  slot: AdSlotCode;
  isPremiumUser: boolean;
}

/**
 * Tải banner tài trợ giáo dục từ server (`GET /api/ads/placement/:slotCode`) theo QD-23:
 * - Tự ẩn hoàn toàn khi `isPremiumUser = true` hoặc server trả `null` (slot tắt / đang chơi game/Quiz).
 * - Tự ghi nhận IMPRESSION (chống đếm lặp ở Redis) mà không gắn bất kỳ script theo dõi bên thứ ba nào.
 */
export function DynamicSafeAdBanner({
  slot,
  isPremiumUser,
}: DynamicSafeAdBannerProps) {
  const [served, setServed] = React.useState<ServedAdBannerDto | null>(null);
  const impressionSentRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (isPremiumUser || !isSupabaseConfigured()) {
      setServed(null);
      return;
    }

    let cancelled = false;
    const supabase = getBrowserSupabaseClient();
    void supabase.auth.getSession().then(async ({ data }) => {
      const token = data.session?.access_token ?? null;
      if (!token || cancelled) return;

      const res = await fetchServedAdPlacement(token, slot);
      if (cancelled || !res.ok || !res.data) {
        if (!cancelled) setServed(null);
        return;
      }

      setServed(res.data);
      if (impressionSentRef.current !== res.data.campaignId) {
        impressionSentRef.current = res.data.campaignId;
        void recordAdEvent(token, {
          campaignId: res.data.campaignId,
          slotCode: slot,
          eventType: "IMPRESSION",
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [slot, isPremiumUser]);

  if (isPremiumUser || !served) {
    return null;
  }

  return (
    <SafeAdBanner
      slot={slot}
      isPremiumUser={false}
      sponsorName={served.sponsorName}
      headline={served.bannerTitle}
      description={served.bannerSubtitle ?? undefined}
      href={served.targetUrl ?? undefined}
    />
  );
}

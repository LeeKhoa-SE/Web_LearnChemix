import { FullFooter, PublicNavbar } from "@/components/layout";
import { LandingView } from "@/features/landing/landing-view";
import { fetchApiHealth } from "@/lib/api-client/health";
import { fetchPublicHighlights } from "@/lib/api-client/public-support";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [health, highlightsRes] = await Promise.all([
    fetchApiHealth(),
    fetchPublicHighlights(),
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <PublicNavbar activeHref="/" />
      <main className="flex-1">
        <LandingView
          health={health}
          highlights={highlightsRes.ok ? highlightsRes.data : null}
          highlightsError={highlightsRes.ok ? null : highlightsRes.message}
        />
      </main>
      <FullFooter
        systemStatus={health.ok ? "ok" : "error"}
        systemTimezone={health.ok ? health.data.timezone : "Asia/Ho_Chi_Minh"}
      />
    </div>
  );
}

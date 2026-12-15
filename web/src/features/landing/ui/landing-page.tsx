import { useAuthConfig } from "@/features/auth/api/auth-config";
import { EditorialContrast } from "@/features/landing/ui/editorial-contrast";
import { LandingFooter } from "@/features/landing/ui/landing-footer";
import { LandingHeader } from "@/features/landing/ui/landing-header";
import { LandingHero } from "@/features/landing/ui/landing-hero";
import { LandingStages } from "@/features/landing/ui/landing-stages";
import { LandingStarterTopics } from "@/features/landing/ui/landing-starter-topics";
import { WorkspacePreview } from "@/features/landing/ui/workspace-preview";

export function LandingPage() {
  const authConfig = useAuthConfig();
  const inviteCodeRequired = authConfig.data?.inviteCodeRequired === true;

  return (
    <div
      className="bg-paper text-ink relative flex min-h-dvh flex-col"
      data-slot="landing-page"
      data-theme="dark"
    >
      <div
        aria-hidden="true"
        className="kora-landing-hero-bg pointer-events-none absolute inset-x-0 top-0 z-0 h-[920px] overflow-hidden"
      >
        <div className="kora-drafting-grid absolute inset-0" />
      </div>

      <a
        className="focus:border-rule-strong focus:bg-paper focus:text-ink sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-[var(--hit)] focus:items-center focus:rounded-md focus:border focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:no-underline"
        href="#main-content"
      >
        Skip to main content
      </a>

      <LandingHeader />

      <main className="relative flex-1" id="main-content" tabIndex={-1}>
        <LandingHero inviteCodeRequired={inviteCodeRequired} />
        <LandingStages />
        <WorkspacePreview />
        <EditorialContrast />
        <LandingStarterTopics />
      </main>

      <LandingFooter />
    </div>
  );
}

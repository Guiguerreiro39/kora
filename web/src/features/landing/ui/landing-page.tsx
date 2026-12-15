import { useAuthConfig } from "@/features/auth/api/auth-config";
import { EditorialContrast } from "@/features/landing/ui/editorial-contrast";
import { LandingFooter } from "@/features/landing/ui/landing-footer";
import { LandingHeader } from "@/features/landing/ui/landing-header";
import { LandingHero } from "@/features/landing/ui/landing-hero";
import { LandingStages } from "@/features/landing/ui/landing-stages";
import { LandingStarterTopics } from "@/features/landing/ui/landing-starter-topics";

export function LandingPage() {
  const authConfig = useAuthConfig();
  const inviteCodeRequired = authConfig.data?.inviteCodeRequired === true;

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col" data-slot="landing-page">
      <a
        className="bg-paper text-ink border-rule-strong sr-only fixed top-3 left-3 z-50 rounded-md border px-4 py-2 text-sm font-medium no-underline focus:not-sr-only"
        href="#main-content"
      >
        Skip to main content
      </a>

      <LandingHeader />

      <main className="flex-1" id="main-content" tabIndex={-1}>
        <LandingHero inviteCodeRequired={inviteCodeRequired} />
        <LandingStages />
        <EditorialContrast />
        <LandingStarterTopics />
      </main>

      <LandingFooter />
    </div>
  );
}

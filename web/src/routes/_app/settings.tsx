import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/features/settings/ui/settings-page";

export const Route = createFileRoute("/_app/settings")({
  component: SettingsRouteComponent,
});

function SettingsRouteComponent() {
  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <SettingsPage />
    </main>
  );
}

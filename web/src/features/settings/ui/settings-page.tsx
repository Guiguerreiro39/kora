import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import * as React from "react";
import { authClient } from "@/features/auth/api/client";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { useLearnerProfile, useUpdateLearnerTimezone } from "@/features/settings/api/me";
import { AiQuotasSection } from "@/features/settings/ui/ai-quotas-section";
import { ArchivedPathsSection } from "@/features/settings/ui/archived-paths-section";
import { decodeApiError } from "@/shared/api/contracts";
import { type Appearance, useAppearance } from "@/shared/lib/appearance";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/format";
import { getSupportedTimeZones } from "@/shared/lib/timezone";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

const APPEARANCE_OPTIONS: ReadonlyArray<{ value: Appearance; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function SettingsPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();

  const profileQuery = useLearnerProfile();
  const updateTimezone = useUpdateLearnerTimezone();
  const { appearance, systemTheme, setAppearance } = useAppearance();
  const appearanceGroupName = React.useId();

  const storedTimezone = profileQuery.data?.timezone ?? DEFAULT_TIME_ZONE;
  const [selectedTimezone, setSelectedTimezone] = React.useState<string>(storedTimezone);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  const timezoneSelectId = React.useId();
  const timezoneHelpId = `${timezoneSelectId}-help`;
  const timezoneErrorId = `${timezoneSelectId}-error`;

  React.useEffect(() => {
    if (profileQuery.data?.timezone) {
      setSelectedTimezone(profileQuery.data.timezone);
    }
  }, [profileQuery.data?.timezone]);

  const timeZones = React.useMemo(() => {
    const supported = getSupportedTimeZones();
    if (storedTimezone && !supported.includes(storedTimezone)) {
      return [storedTimezone, ...supported];
    }
    return supported;
  }, [storedTimezone]);

  const isDirty = selectedTimezone !== storedTimezone;

  async function handleSaveTimezone(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice(null);
    setErrorMessage(null);

    try {
      await updateTimezone.mutateAsync(selectedTimezone);
      setSavedNotice("Timezone saved.");
    } catch (err) {
      const decoded = decodeApiError(err);
      setErrorMessage(decoded.message || "Could not update timezone.");
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);
    setErrorMessage(null);
    try {
      await authClient.signOut();
      queryClient.clear();
      queryClient.setQueryData(authSessionQueryOptions.queryKey, null);
      await router.invalidate();
      await navigate({ to: "/login" });
    } catch {
      setErrorMessage("Could not sign out. Please try again.");
      setIsSigningOut(false);
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          Settings
        </h1>
        <p className="text-graphite mt-1 text-pretty">
          Manage your Kora timezone and session preferences.
        </p>
      </header>

      <section className="border-rule border-t pt-6">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Account</h2>
        <dl className="mt-4 grid grid-cols-[120px_1fr] items-baseline gap-y-2 text-sm">
          <dt className="text-graphite">Name</dt>
          <dd className="text-ink font-medium">{profileQuery.data?.name ?? "—"}</dd>
          <dt className="text-graphite">Email</dt>
          <dd className="text-ink">{profileQuery.data?.email ?? "—"}</dd>
        </dl>
      </section>

      <section className="border-rule border-t pt-6">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Appearance</h2>
        <p className="text-graphite mt-1 text-sm text-pretty">
          Choose how Kora looks on this browser.{" "}
          {appearance === "system"
            ? `Currently following your device (${systemTheme}).`
            : `Pinned to ${appearance} mode.`}
        </p>

        <fieldset className="mt-4 max-w-sm border-0 p-0">
          <legend className="sr-only">Appearance mode</legend>
          <div className="border-rule-strong divide-rule grid grid-cols-3 divide-x rounded-md border">
            {APPEARANCE_OPTIONS.map((option) => {
              const checked = appearance === option.value;
              return (
                <label
                  key={option.value}
                  className={cn(
                    "has-[:focus-visible]:outline-accent relative flex min-h-[var(--hit)] cursor-pointer items-center justify-center px-3 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out select-none first:rounded-l-[5px] last:rounded-r-[5px] has-[:focus-visible]:z-10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 motion-reduce:transition-none md:min-h-9",
                    checked
                      ? "bg-accent-wash text-accent"
                      : "bg-paper text-graphite hover:bg-paper-2 hover:text-ink",
                  )}
                >
                  <input
                    checked={checked}
                    className="sr-only"
                    name={appearanceGroupName}
                    onChange={() => {
                      setAppearance(option.value);
                    }}
                    type="radio"
                    value={option.value}
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section className="border-rule border-t pt-6">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Timezone</h2>
        <p className="text-graphite mt-1 text-sm text-pretty" id={timezoneHelpId}>
          Weekly Streaks follow Monday through Sunday in your selected timezone.
        </p>

        <form className="mt-4 space-y-4" onSubmit={handleSaveTimezone}>
          <div className="grid max-w-sm gap-1.5">
            <label className="text-ink text-sm font-medium" htmlFor={timezoneSelectId}>
              Timezone
            </label>
            <select
              aria-describedby={errorMessage ? timezoneErrorId : timezoneHelpId}
              aria-invalid={Boolean(errorMessage)}
              className="border-rule-strong bg-paper text-ink aria-invalid:border-alarm flex h-[var(--hit)] w-full rounded-md border px-3 text-[16px] transition-colors disabled:cursor-not-allowed disabled:opacity-45"
              disabled={profileQuery.isPending || updateTimezone.isPending}
              id={timezoneSelectId}
              name="timezone"
              onChange={(e) => {
                setSavedNotice(null);
                setErrorMessage(null);
                setSelectedTimezone(e.target.value);
              }}
              value={selectedTimezone}
            >
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </div>

          {errorMessage ? (
            <p className="text-alarm text-sm" id={timezoneErrorId} role="alert">
              {errorMessage}
            </p>
          ) : null}

          {savedNotice ? (
            <p aria-live="polite" className="text-graphite text-sm" role="status">
              {savedNotice}
            </p>
          ) : null}

          <Button
            busy={updateTimezone.isPending}
            className="w-full md:w-auto"
            disabled={!isDirty || profileQuery.isPending}
            type="submit"
            variant="go"
          >
            Save timezone
          </Button>
        </form>
      </section>

      <AiQuotasSection />

      <ArchivedPathsSection />

      <section className="border-rule border-t pt-6">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Session</h2>
        <p className="text-graphite mt-1 text-sm text-pretty">Sign out of Kora on this browser.</p>
        <div className="mt-4">
          <Button
            busy={isSigningOut}
            className="w-full md:w-auto"
            onClick={handleSignOut}
            type="button"
            variant="line"
          >
            Sign out
          </Button>
        </div>
      </section>
    </div>
  );
}

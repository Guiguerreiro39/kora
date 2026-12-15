import { Link } from "@tanstack/react-router";
import * as React from "react";
import { type Appearance, useAppearance } from "@/shared/lib/appearance";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Wordmark } from "@/shared/ui/wordmark";

const APPEARANCE_OPTIONS: ReadonlyArray<{ value: Appearance; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export function LandingHeader() {
  const { appearance, setAppearance } = useAppearance();
  const appearanceGroupName = React.useId();

  return (
    <header className="border-rule bg-paper border-b">
      <div className="mx-auto flex w-full max-w-[1040px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8 md:py-4">
        <Wordmark className="px-0" />

        <div className="flex flex-wrap items-center gap-2 md:gap-3">
          <fieldset className="border-0 p-0">
            <legend className="sr-only">Appearance</legend>
            <div className="border-rule-strong divide-rule inline-grid grid-cols-3 divide-x rounded-md border">
              {APPEARANCE_OPTIONS.map((option) => {
                const checked = appearance === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "has-[:focus-visible]:outline-accent relative flex min-h-[var(--hit)] cursor-pointer items-center justify-center px-2.5 text-xs font-medium transition-colors duration-[var(--t-press)] ease-out select-none first:rounded-l-[5px] last:rounded-r-[5px] has-[:focus-visible]:z-10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 motion-reduce:transition-none md:min-h-9 md:px-3 md:text-sm",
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

          <nav aria-label="Account" className="flex items-center gap-2">
            <Button asChild variant="text">
              <Link to="/login">Sign in</Link>
            </Button>
            <Button asChild variant="line">
              <Link to="/signup">Create account</Link>
            </Button>
          </nav>
        </div>
      </div>
    </header>
  );
}

import { Link } from "@tanstack/react-router";
import * as React from "react";
import { LANDING_NAV_LINKS } from "@/features/landing/model/landing-content";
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
  const [isScrolled, setIsScrolled] = React.useState(false);

  React.useEffect(() => {
    const updateScrolled = () => {
      setIsScrolled(window.scrollY > 8);
    };

    updateScrolled();
    window.addEventListener("scroll", updateScrolled, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScrolled);
    };
  }, []);

  return (
    <header
      className={cn(
        "relative z-40 border-b transition-[background-color,border-color] duration-[var(--t-ui)] ease-out motion-reduce:transition-none md:sticky md:top-0",
        isScrolled ? "border-rule bg-paper" : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3 md:flex-nowrap md:px-8 md:py-4">
        <Wordmark className="shrink-0 px-0 text-[17px]" />

        <nav aria-label="Sections" className="hidden items-center gap-5 md:flex lg:gap-7">
          {LANDING_NAV_LINKS.map((link) => (
            <a
              key={link.href}
              className="text-graphite hover:text-ink rounded-md py-1 text-sm font-medium whitespace-nowrap no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
              href={link.href}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="contents md:flex md:shrink-0 md:items-center md:gap-3">
          <fieldset className="order-3 w-full border-0 p-0 md:order-none md:w-auto">
            <legend className="sr-only">Appearance</legend>
            <div className="border-rule-strong divide-rule grid w-full grid-cols-3 divide-x rounded-md border md:inline-grid md:w-auto">
              {APPEARANCE_OPTIONS.map((option) => {
                const checked = appearance === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "has-[:focus-visible]:outline-accent relative flex min-h-[var(--hit)] cursor-pointer items-center justify-center px-2.5 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out select-none first:rounded-l-[5px] last:rounded-r-[5px] has-[:focus-visible]:z-10 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 motion-reduce:transition-none md:min-h-9 lg:px-3",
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

          <nav
            aria-label="Account"
            className="order-2 flex shrink-0 items-center gap-1.5 md:order-none md:gap-2"
          >
            <Button asChild className="px-2.5 md:px-2" variant="text">
              <Link to="/login">Sign in</Link>
            </Button>
            <Button asChild className="px-3.5 md:px-3 lg:px-4" variant="line">
              <Link to="/signup">Create account</Link>
            </Button>
          </nav>
        </div>
      </div>
    </header>
  );
}

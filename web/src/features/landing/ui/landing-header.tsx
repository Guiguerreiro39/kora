import { Link } from "@tanstack/react-router";
import { m, useReducedMotion, useScroll } from "motion/react";
import * as React from "react";
import { LANDING_NAV_LINKS } from "@/features/landing/model/landing-content";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Wordmark } from "@/shared/ui/wordmark";

export function LandingHeader() {
  const [isScrolled, setIsScrolled] = React.useState(false);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const { scrollYProgress } = useScroll();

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
        "sticky top-0 z-40 border-b transition-[background-color,border-color] duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
        isScrolled ? "border-rule bg-paper" : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-4 px-4 py-3 md:px-8 md:py-4">
        <Wordmark className="shrink-0 px-0 text-[17px]" />

        <nav aria-label="Sections" className="hidden items-center gap-7 md:flex">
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

        <nav aria-label="Account" className="flex shrink-0 items-center gap-2">
          <Button asChild className="px-2.5 md:px-2" variant="text">
            <Link to="/login">Sign in</Link>
          </Button>
          <Button asChild className="px-3.5 md:px-4" variant="line">
            <Link to="/signup">Create account</Link>
          </Button>
        </nav>
      </div>

      {shouldReduceMotion ? null : (
        <m.div
          aria-hidden="true"
          className={cn(
            "bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left transition-opacity duration-[var(--t-ui)] ease-out",
            isScrolled ? "opacity-100" : "opacity-0",
          )}
          style={{ scaleX: scrollYProgress }}
        />
      )}
    </header>
  );
}

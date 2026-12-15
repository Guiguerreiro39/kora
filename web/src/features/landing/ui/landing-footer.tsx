import { Link } from "@tanstack/react-router";
import { Wordmark } from "@/shared/ui/wordmark";

export function LandingFooter() {
  return (
    <footer className="border-rule bg-paper relative z-10 border-t">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-4 py-8 md:flex-row md:items-center md:justify-between md:px-8 md:py-10">
        <div className="flex flex-col gap-1">
          <Wordmark className="px-0" />
          <p className="text-pencil text-sm text-pretty">
            Structured AI learning Paths for self-directed Learners.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap items-center gap-5">
          <Link
            className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center rounded-md text-sm font-medium no-underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out hover:underline motion-reduce:transition-none md:min-h-0 md:min-w-0 md:justify-start"
            to="/login"
          >
            Sign in
          </Link>
          <Link
            className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center rounded-md text-sm font-medium no-underline underline-offset-4 transition-colors duration-[var(--t-press)] ease-out hover:underline motion-reduce:transition-none md:min-h-0 md:min-w-0 md:justify-start"
            to="/signup"
          >
            Create account
          </Link>
        </nav>
      </div>
    </footer>
  );
}

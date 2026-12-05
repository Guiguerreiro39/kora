import { Link } from "@tanstack/react-router";
import * as React from "react";
import { Button } from "@/shared/ui/button";

const STARTER_TOPICS = [
  "Web Application Security",
  "Rust Systems Programming",
  "Kubernetes & Cloud Infrastructure",
  "SQL & Database Internals",
] as const;

export interface EmptyPathsProps {
  archivedPathCount?: number;
}

export function EmptyPaths({ archivedPathCount = 0 }: EmptyPathsProps) {
  const starterTopicsHeadingId = React.useId();

  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <div className="border-rule border-b py-6">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          Start your first Path
        </h1>
        <p className="text-graphite mt-2 max-w-[48ch] text-pretty">
          You don’t have any active Paths yet. Describe a topic you want to learn and Kora will
          build structured Chapters, Study Briefs, Resources, and Quizzes for you.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button asChild variant="go">
            <Link to="/new">+ New Path</Link>
          </Button>
          {archivedPathCount > 0 ? (
            <Button asChild variant="line">
              <Link to="/settings">View archived Paths</Link>
            </Button>
          ) : null}
        </div>
      </div>

      <section aria-labelledby={starterTopicsHeadingId} className="py-6">
        <h2
          className="text-ink text-base font-semibold tracking-[-0.01em]"
          id={starterTopicsHeadingId}
        >
          Or start from a topic
        </h2>
        <p className="text-graphite mt-1 max-w-[48ch] text-sm text-pretty">
          Pick a starting point to prefill your Intake conversation and tailor it to your level.
        </p>
        <ul className="mt-4 flex list-none flex-wrap gap-2 p-0">
          {STARTER_TOPICS.map((topic) => (
            <li key={topic}>
              <Link
                className="border-rule-strong bg-paper text-ink hover:bg-paper-2 inline-flex min-h-[var(--hit)] items-center rounded-md border px-3.5 text-sm font-medium no-underline transition-[background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-9"
                search={{ topic }}
                to="/new"
              >
                {topic}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

import { Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";

export interface EmptyPathsProps {
  archivedPathCount?: number;
}

export function EmptyPaths({ archivedPathCount = 0 }: EmptyPathsProps) {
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
    </main>
  );
}

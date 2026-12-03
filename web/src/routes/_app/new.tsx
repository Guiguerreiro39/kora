import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";

export const Route = createFileRoute("/_app/new")({
  component: NewPathRoute,
});

function NewPathRoute() {
  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <div className="border-rule border-b py-6">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          New Path
        </h1>
        <p className="text-graphite mt-2 max-w-[48ch] text-pretty">
          Conversational AI Intake for generating new private Paths is coming next. You’ll describe
          any topic, refine a Draft Path, and start studying immediately.
        </p>
        <div className="mt-5">
          <Button asChild variant="line">
            <Link to="/">Back to Paths</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

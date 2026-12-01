import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/roadmap")({
  component: RoadmapPage,
});

function RoadmapPage() {
  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
        Roadmap
      </h1>
    </main>
  );
}

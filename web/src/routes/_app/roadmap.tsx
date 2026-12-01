import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/roadmap")({
  component: RoadmapPage,
});

function RoadmapPage() {
  return (
    <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
      Roadmap
    </h1>
  );
}

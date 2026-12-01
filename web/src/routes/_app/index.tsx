import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/")({
  component: HomePage,
});

function HomePage() {
  return (
    <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
      Home
    </h1>
  );
}

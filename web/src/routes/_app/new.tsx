import { createFileRoute } from "@tanstack/react-router";
import { NewPathPage } from "@/features/intakes/ui/new-path-page";

export const Route = createFileRoute("/_app/new")({
  component: NewPathPage,
});

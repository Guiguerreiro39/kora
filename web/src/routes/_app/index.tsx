import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/features/progress/ui/home-page";

export const Route = createFileRoute("/_app/")({
  component: HomePage,
});

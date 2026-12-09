import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { RoadmapPage } from "@/features/progress/ui/roadmap-page";

export interface PathPlanSearch {
  open?: string;
}

function parseOpenChapterIds(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

function serializeOpenChapterIds(ids: readonly string[]): string | undefined {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  return unique.length > 0 ? unique.join(",") : undefined;
}

export const Route = createFileRoute("/_app/paths/$pathId/plan")({
  validateSearch: (search: Record<string, unknown>): PathPlanSearch => {
    if (typeof search.open !== "string") {
      return {};
    }
    const normalized = serializeOpenChapterIds(parseOpenChapterIds(search.open));
    return normalized ? { open: normalized } : {};
  },
  component: PathPlanRoute,
});

function PathPlanRoute() {
  const { pathId } = Route.useParams();
  const { open } = Route.useSearch();
  const navigate = Route.useNavigate();

  const openChapterIds = React.useMemo(() => parseOpenChapterIds(open), [open]);

  const handleToggleChapter = React.useCallback(
    (chapterId: string, nextOpen: boolean) => {
      void navigate({
        replace: true,
        resetScroll: false,
        search: (prev) => {
          const current = parseOpenChapterIds(prev.open);
          const next = nextOpen
            ? [...current, chapterId]
            : current.filter((id) => id !== chapterId);
          return {
            ...prev,
            open: serializeOpenChapterIds(next),
          };
        },
      });
    },
    [navigate],
  );

  return (
    <main className="min-w-0 flex-1" data-slot="path-plan-main">
      <RoadmapPage
        onToggleChapter={handleToggleChapter}
        openChapterIds={openChapterIds}
        pathId={pathId}
      />
    </main>
  );
}

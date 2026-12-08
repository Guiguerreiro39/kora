import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { SkillTreePrototype } from "@/features/progress/ui/prototype/skill-tree-prototype";
import type { SkillTreeVariantKey } from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import { RoadmapPage } from "@/features/progress/ui/roadmap-page";

export interface PathPlanSearch {
  open?: string;
  variant?: SkillTreeVariantKey;
}

function parsePrototypeVariant(value: unknown): SkillTreeVariantKey | undefined {
  if (!import.meta.env.DEV) {
    return undefined;
  }
  if (value === "A" || value === "B" || value === "C") {
    return value;
  }
  return undefined;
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
    const result: PathPlanSearch = {};
    if (typeof search.open === "string") {
      const normalized = serializeOpenChapterIds(parseOpenChapterIds(search.open));
      if (normalized) {
        result.open = normalized;
      }
    }
    const variant = parsePrototypeVariant(search.variant);
    if (variant) {
      result.variant = variant;
    }
    return result;
  },
  component: PathPlanRoute,
});

function PathPlanRoute() {
  const { pathId } = Route.useParams();
  const { open, variant } = Route.useSearch();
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

  if (variant) {
    return (
      <main className="min-w-0 flex-1">
        <SkillTreePrototype
          onVariantChange={(nextVariant) => {
            void navigate({
              replace: true,
              search: (prev) => ({ ...prev, variant: nextVariant }),
            });
          }}
          variant={variant}
        />
      </main>
    );
  }

  return (
    <main className="max-w-[var(--column)] min-w-0 flex-1">
      <RoadmapPage
        onToggleChapter={handleToggleChapter}
        openChapterIds={openChapterIds}
        pathId={pathId}
      />
    </main>
  );
}

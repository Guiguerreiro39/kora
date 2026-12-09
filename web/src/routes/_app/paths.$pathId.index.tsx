import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { HomePage } from "@/features/progress/ui/home-page";

export interface PathTodaySearch {
  chapter?: string;
}

export const Route = createFileRoute("/_app/paths/$pathId/")({
  validateSearch: (search: Record<string, unknown>): PathTodaySearch => {
    const rawChapter = search.chapter;
    if (typeof rawChapter === "string" && rawChapter.trim().length > 0) {
      return { chapter: rawChapter.trim() };
    }
    return {};
  },
  component: PathTodayRoute,
});

function PathTodayRoute() {
  const { pathId } = Route.useParams();
  const { chapter } = Route.useSearch();
  const navigate = Route.useNavigate();

  const handleFocusChapter = React.useCallback(
    (chapterId: string | null) => {
      void navigate({
        replace: true,
        search: (prev: PathTodaySearch) => {
          if (!chapterId) {
            if (!prev.chapter) {
              return prev;
            }
            const next = { ...prev };
            delete next.chapter;
            return next;
          }
          if (prev.chapter === chapterId) {
            return prev;
          }
          return { ...prev, chapter: chapterId };
        },
      });
    },
    [navigate],
  );

  return (
    <HomePage
      focusedChapterId={chapter ?? null}
      onFocusChapterChange={handleFocusChapter}
      pathId={pathId}
    />
  );
}

import { Link } from "@tanstack/react-router";
import { PathLifecycleActions } from "@/features/progress/ui/path-lifecycle-actions";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import { formatBadgeCount } from "@/shared/lib/format";

export interface PathTabsProps {
  pathId: string;
}

export function PathTabs({ pathId }: PathTabsProps) {
  const { data: progress } = useGetApiV1PathsPathId(pathId);

  const stepsCount = progress ? `${progress.totals.done}/${progress.totals.total}` : undefined;
  const badgesCount = progress ? formatBadgeCount(progress.badges) : undefined;

  return (
    <header className="border-rule mb-6 border-b">
      {progress ? <PathLifecycleActions path={progress.path} /> : null}
      <nav aria-label="Path views" className="-mb-px flex items-center gap-6">
        <Link
          activeOptions={{ exact: true }}
          activeProps={{ "aria-current": "page" }}
          className="text-graphite hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink flex min-h-[var(--hit)] items-center gap-2 border-b-2 border-transparent pb-2.5 text-sm font-medium no-underline md:min-h-0"
          params={{ pathId }}
          to="/paths/$pathId"
        >
          <span>Today</span>
        </Link>
        <Link
          activeOptions={{ exact: true }}
          activeProps={{ "aria-current": "page" }}
          className="text-graphite hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink flex min-h-[var(--hit)] items-center gap-2 border-b-2 border-transparent pb-2.5 text-sm font-medium no-underline md:min-h-0"
          params={{ pathId }}
          to="/paths/$pathId/plan"
        >
          <span>Path</span>
          {stepsCount ? (
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              {stepsCount}
            </span>
          ) : null}
        </Link>
        <Link
          activeOptions={{ exact: true }}
          activeProps={{ "aria-current": "page" }}
          className="text-graphite hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink flex min-h-[var(--hit)] items-center gap-2 border-b-2 border-transparent pb-2.5 text-sm font-medium no-underline md:min-h-0"
          params={{ pathId }}
          to="/paths/$pathId/badges"
        >
          <span>Badges</span>
          {badgesCount ? (
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              {badgesCount}
            </span>
          ) : null}
        </Link>
        <Link
          activeOptions={{ exact: true }}
          activeProps={{ "aria-current": "page" }}
          className="text-graphite hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink flex min-h-[var(--hit)] items-center gap-2 border-b-2 border-transparent pb-2.5 text-sm font-medium no-underline md:min-h-0"
          params={{ pathId }}
          to="/paths/$pathId/notes"
        >
          <span>Notes</span>
        </Link>
        {progress?.path.intakeId ? (
          <Link
            activeOptions={{ exact: true }}
            activeProps={{ "aria-current": "page" }}
            className="text-graphite hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink flex min-h-[var(--hit)] items-center gap-2 border-b-2 border-transparent pb-2.5 text-sm font-medium no-underline md:min-h-0"
            params={{ pathId }}
            to="/paths/$pathId/intake"
          >
            <span>Original Intake</span>
          </Link>
        ) : null}
      </nav>
    </header>
  );
}

import { Link } from "@tanstack/react-router";
import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import { PathLifecycleActions } from "@/features/progress/ui/path-lifecycle-actions";
import { useGetApiV1PathsPathId } from "@/shared/api/generated/endpoints";
import { formatBadgeCount } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface PathTabsProps {
  pathId: string;
}

const TAB_LINK_CLASS =
  "text-graphite hover:text-ink aria-[current=page]:text-ink relative flex min-h-[var(--hit)] shrink-0 items-center gap-2 pb-2.5 text-sm font-medium whitespace-nowrap no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-0";

function ActiveTabIndicator({
  layoutId,
  reducedMotion,
}: {
  layoutId: string;
  reducedMotion: boolean;
}) {
  return (
    <m.span
      aria-hidden="true"
      className="bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
      data-slot="path-tab-indicator"
      layoutId={reducedMotion ? undefined : layoutId}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: KORA_EASE_OUT }}
    />
  );
}

export function PathTabs({ pathId }: PathTabsProps) {
  const { data: progress } = useGetApiV1PathsPathId(pathId);
  const shouldReduceMotion = Boolean(useReducedMotion());
  const navRef = React.useRef<HTMLElement>(null);

  const stepsCount = progress ? `${progress.totals.done}/${progress.totals.total}` : undefined;
  const badgesCount = progress ? formatBadgeCount(progress.badges) : undefined;
  const hasIntake = Boolean(progress?.path.intakeId);
  const indicatorLayoutId = `path-tab-indicator-${pathId}`;

  // Fallback for browsers without CSS scroll-driven animations: toggle .more-start/.more-end
  React.useEffect(() => {
    void hasIntake;
    const scroller = navRef.current;
    if (!scroller || typeof IntersectionObserver === "undefined") {
      return;
    }
    if (typeof CSS !== "undefined" && CSS.supports?.("animation-timeline", "scroll()")) {
      return;
    }

    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === first) {
            scroller.classList.toggle("more-start", entry.intersectionRatio < 1);
          }
          if (entry.target === last) {
            scroller.classList.toggle("more-end", entry.intersectionRatio < 1);
          }
        }
      },
      { root: scroller, threshold: 1, rootMargin: "1px" },
    );

    observer.observe(first);
    if (last !== first) {
      observer.observe(last);
    }

    return () => {
      observer.disconnect();
      scroller.classList.remove("more-start", "more-end");
    };
  }, [hasIntake]);

  return (
    <header className="border-rule mb-6 min-w-0 shrink-0 border-b">
      {progress ? <PathLifecycleActions path={progress.path} /> : null}
      <nav
        ref={navRef}
        aria-label="Path views"
        className={cn("scroll-fade-x -mb-px flex min-w-0 items-center gap-6 overflow-x-auto")}
      >
        <Link
          activeOptions={{ exact: true, includeSearch: false }}
          activeProps={{ "aria-current": "page" }}
          className={TAB_LINK_CLASS}
          params={{ pathId }}
          to="/paths/$pathId"
        >
          {({ isActive }) => (
            <>
              <span>Today</span>
              {isActive ? (
                <ActiveTabIndicator
                  layoutId={indicatorLayoutId}
                  reducedMotion={shouldReduceMotion}
                />
              ) : null}
            </>
          )}
        </Link>
        <Link
          activeOptions={{ exact: true, includeSearch: false }}
          activeProps={{ "aria-current": "page" }}
          className={TAB_LINK_CLASS}
          params={{ pathId }}
          to="/paths/$pathId/plan"
        >
          {({ isActive }) => (
            <>
              <span>Path</span>
              {stepsCount ? (
                <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                  {stepsCount}
                </span>
              ) : null}
              {isActive ? (
                <ActiveTabIndicator
                  layoutId={indicatorLayoutId}
                  reducedMotion={shouldReduceMotion}
                />
              ) : null}
            </>
          )}
        </Link>
        <Link
          activeOptions={{ exact: true, includeSearch: false }}
          activeProps={{ "aria-current": "page" }}
          className={TAB_LINK_CLASS}
          params={{ pathId }}
          to="/paths/$pathId/badges"
        >
          {({ isActive }) => (
            <>
              <span>Badges</span>
              {badgesCount ? (
                <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                  {badgesCount}
                </span>
              ) : null}
              {isActive ? (
                <ActiveTabIndicator
                  layoutId={indicatorLayoutId}
                  reducedMotion={shouldReduceMotion}
                />
              ) : null}
            </>
          )}
        </Link>
        <Link
          activeOptions={{ exact: true, includeSearch: false }}
          activeProps={{ "aria-current": "page" }}
          className={TAB_LINK_CLASS}
          params={{ pathId }}
          to="/paths/$pathId/notes"
        >
          {({ isActive }) => (
            <>
              <span>Notes</span>
              {isActive ? (
                <ActiveTabIndicator
                  layoutId={indicatorLayoutId}
                  reducedMotion={shouldReduceMotion}
                />
              ) : null}
            </>
          )}
        </Link>
        {hasIntake ? (
          <Link
            activeOptions={{ exact: true, includeSearch: false }}
            activeProps={{ "aria-current": "page" }}
            className={TAB_LINK_CLASS}
            params={{ pathId }}
            to="/paths/$pathId/intake"
          >
            {({ isActive }) => (
              <>
                <span>Original Intake</span>
                {isActive ? (
                  <ActiveTabIndicator
                    layoutId={indicatorLayoutId}
                    reducedMotion={shouldReduceMotion}
                  />
                ) : null}
              </>
            )}
          </Link>
        ) : null}
      </nav>
    </header>
  );
}

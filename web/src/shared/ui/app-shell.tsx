import { Link, useParams, useRouterState } from "@tanstack/react-router";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { useGetApiV1Paths } from "@/shared/api/generated/endpoints";
import { formatWeekUnit } from "@/shared/lib/format";
import {
  hasOpenModalDialog,
  isEditableTarget,
  isQuickSwitcherShortcut,
} from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/utils";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Spinner } from "@/shared/ui/loader";
import {
  type DraftNavStatus,
  type DraftPathNavItem,
  getDraftNavStatus,
  getDraftStatusLabel,
  QuickSwitcher,
} from "@/shared/ui/quick-switcher";
import { Wordmark } from "@/shared/ui/wordmark";

export type { DraftPathNavItem };

export interface AppShellProps {
  children: React.ReactNode;
  draftPaths?: readonly DraftPathNavItem[];
  className?: string;
}

interface IconProps {
  className?: string;
}

function HomeIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M4 11 12 4l8 7v9h-5v-5H9v5H4z" />
    </svg>
  );
}

function TodayIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="m14.8 9.2-1.8 4.6-4.6 1.8 1.8-4.6 4.6-1.8Z" />
    </svg>
  );
}

function PathIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M5 5h14M5 12h14M5 19h9" />
      <circle cx="19" cy="19" r="1.2" />
    </svg>
  );
}

function PlusIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function SettingsIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

function SearchIcon({ className }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function DraftStatusIcon({ status }: { status: DraftNavStatus }) {
  if (status === "clarifying") {
    return (
      <svg
        aria-hidden="true"
        className="text-pencil size-4 shrink-0"
        data-status="clarifying"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="M21 12a8 8 0 0 1-8 8H5l-2 2v-6a8 8 0 1 1 18-4Z" />
      </svg>
    );
  }
  if (status === "generating") {
    return <Spinner className="shrink-0" data-status="generating" size="sm" tone="accent" />;
  }
  if (status === "failed") {
    return (
      <svg
        aria-hidden="true"
        className="text-alarm size-4 shrink-0"
        data-status="failed"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4.5M12 16h.01" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className="text-pencil size-4 shrink-0"
      data-status="ready"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      <path d="m14 6 4 4" />
    </svg>
  );
}

export function AppShell({ children, draftPaths = [], className }: AppShellProps) {
  const { data: pathList } = useGetApiV1Paths();
  const params = useParams({ strict: false }) as { pathId?: string };
  const location = useRouterState({ select: (state) => state.location });
  const [mobilePathsOpen, setMobilePathsOpen] = React.useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = React.useState(false);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const draftPathsHeadingId = React.useId();

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || !isQuickSwitcherShortcut(event)) {
        return;
      }
      if (quickSwitcherOpen) {
        event.preventDefault();
        setQuickSwitcherOpen(false);
        return;
      }
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) {
        return;
      }
      if (hasOpenModalDialog()) {
        return;
      }
      event.preventDefault();
      setQuickSwitcherOpen(true);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [quickSwitcherOpen]);

  const activePaths = pathList?.paths ?? [];
  const routePathId = params.pathId;
  const routeIntakeId =
    location.pathname === "/new" &&
    typeof (location.search as { intakeId?: unknown } | undefined)?.intakeId === "string" &&
    (location.search as { intakeId: string }).intakeId.trim().length > 0
      ? (location.search as { intakeId: string }).intakeId
      : undefined;
  const totalXp = pathList?.totals.xp;
  const streakCurrent = pathList?.streak.current;
  const xpLabel = totalXp !== undefined ? `${totalXp} XP` : undefined;

  const focusMainContent = React.useCallback(() => {
    const mainTarget = contentRef.current?.querySelector<HTMLElement>("main") ?? contentRef.current;
    if (!mainTarget) {
      return;
    }
    if (!mainTarget.hasAttribute("tabindex")) {
      mainTarget.setAttribute("tabindex", "-1");
    }
    mainTarget.focus();
  }, []);

  React.useEffect(() => {
    function handleHashChange() {
      if (window.location.hash === "#main-content") {
        focusMainContent();
      }
    }
    window.addEventListener("hashchange", handleHashChange);
    return () => {
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [focusMainContent]);

  return (
    <div
      className={cn("bg-paper text-ink flex min-h-dvh flex-col md:flex-row", className)}
      data-slot="app-shell"
    >
      <a
        className="focus:border-rule-strong focus:bg-paper focus:text-ink sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:min-h-[var(--hit)] focus:items-center focus:rounded-md focus:border focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:no-underline"
        href="#main-content"
      >
        Skip to main content
      </a>

      <aside className="bg-paper border-rule md:bg-paper-2 sticky top-0 z-10 flex h-[52px] shrink-0 items-center justify-between gap-2 border-b px-4 md:h-dvh md:w-[var(--sidebar)] md:flex-col md:items-stretch md:justify-start md:gap-5 md:self-start md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="flex min-w-0 items-center gap-2 md:block">
          <Wordmark />
          {activePaths.length > 0 || draftPaths.length > 0 ? (
            <button
              aria-expanded={mobilePathsOpen}
              aria-haspopup="dialog"
              aria-label="Switch Path"
              className="border-rule-strong bg-paper text-graphite hover:bg-paper-2 hover:text-ink flex min-h-[var(--hit)] min-w-0 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none md:hidden"
              onClick={() => {
                setMobilePathsOpen((open) => !open);
              }}
              type="button"
            >
              <span className="max-w-[140px] truncate">
                {activePaths.find((item) => item.id === routePathId)?.title ??
                  (activePaths.length > 0 ? "Paths" : "Drafts")}
              </span>
              <svg
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                  mobilePathsOpen && "rotate-180",
                )}
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.6}
                viewBox="0 0 24 24"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1 md:hidden">
          <button
            aria-label="Open Quick Switcher"
            className="text-graphite hover:bg-paper-2 hover:text-ink grid size-[var(--hit)] cursor-pointer place-items-center rounded-md border-0 bg-transparent transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
            onClick={() => {
              setQuickSwitcherOpen(true);
            }}
            type="button"
          >
            <SearchIcon className="size-4" />
          </button>
          {xpLabel ? (
            <span className="font-mono text-sm font-medium tracking-normal tabular-nums">
              {xpLabel}
            </span>
          ) : null}
        </div>

        {/* Desktop sidebar navigation */}
        <div className="hidden md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-4">
          <button
            aria-label="Open Quick Switcher"
            className="bg-paper border-rule-strong hover:border-ink text-graphite hover:text-ink flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 text-sm transition-[color,border-color,background-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none"
            onClick={() => {
              setQuickSwitcherOpen(true);
            }}
            type="button"
          >
            <span className="flex min-w-0 items-center gap-2">
              <SearchIcon className="text-pencil size-3.5 shrink-0" />
              <span className="truncate">Search…</span>
            </span>
            <kbd className="text-pencil shrink-0 font-mono text-xs font-medium">⌘&nbsp;K</kbd>
          </button>

          <nav aria-label="Paths" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
            <Link
              activeOptions={{ exact: true, includeSearch: false }}
              activeProps={{ "aria-current": "page" }}
              className="text-graphite hover:bg-paper hover:text-ink aria-[current=page]:bg-accent-wash aria-[current=page]:border-accent-border aria-[current=page]:text-ink mb-1 flex h-[34px] shrink-0 items-center gap-2 rounded-md border border-transparent px-2 text-sm font-medium no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none"
              to="/"
            >
              {({ isActive }) => (
                <>
                  <HomeIcon className={cn("size-4 shrink-0", isActive && "text-accent")} />
                  <span>Home</span>
                </>
              )}
            </Link>

            {activePaths.length > 0 ? (
              activePaths.map((item) => {
                const isSelected = item.id === routePathId;
                const percent = item.total > 0 ? Math.round((item.done / item.total) * 100) : 0;
                return (
                  <Link
                    key={item.id}
                    aria-current={isSelected ? "page" : undefined}
                    className={cn(
                      "flex flex-col gap-1.5 rounded-md border px-2 py-2 text-sm no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                      isSelected
                        ? "bg-accent-wash border-accent-border text-ink font-medium"
                        : "text-graphite hover:bg-paper hover:text-ink border-transparent",
                    )}
                    params={{ pathId: item.id }}
                    to="/paths/$pathId"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate">{item.title}</span>
                      <span className="text-pencil shrink-0 font-mono text-xs font-medium tracking-normal tabular-nums">
                        {item.done}/{item.total}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="bg-rule block h-[2px] w-full overflow-hidden rounded-[1px]"
                    >
                      <span className="bg-accent block h-full" style={{ width: `${percent}%` }} />
                    </span>
                  </Link>
                );
              })
            ) : (
              <p className="text-pencil px-2 py-1 text-xs">No active Paths</p>
            )}

            <Link
              activeOptions={{ exact: true, includeSearch: routeIntakeId !== undefined }}
              activeProps={{ "aria-current": "page" }}
              className="text-graphite hover:bg-paper hover:text-ink aria-[current=page]:bg-accent-wash aria-[current=page]:border-accent-border aria-[current=page]:text-ink mt-1 flex h-[34px] items-center gap-2 rounded-md border border-transparent px-2 text-sm font-medium no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none"
              to="/new"
            >
              {({ isActive }) => (
                <>
                  <PlusIcon className={cn("size-4 shrink-0", isActive && "text-accent")} />
                  <span>New Path</span>
                </>
              )}
            </Link>

            {draftPaths.length > 0 ? (
              <section
                aria-labelledby={draftPathsHeadingId}
                className="border-rule mt-2 border-t pt-2.5"
              >
                <h2 className="text-pencil px-2 pb-1 text-xs font-medium" id={draftPathsHeadingId}>
                  Drafts
                </h2>
                <div className="flex flex-col gap-0.5">
                  {draftPaths.map((draft) => {
                    const status = getDraftNavStatus(draft);
                    const statusLabel = getDraftStatusLabel(status);
                    return (
                      <Link
                        key={draft.id}
                        activeOptions={{ exact: true, includeSearch: true }}
                        activeProps={{ "aria-current": "page" }}
                        className="text-graphite hover:bg-paper hover:text-ink aria-[current=page]:bg-accent-wash aria-[current=page]:border-accent-border aria-[current=page]:text-ink flex items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-sm no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out aria-[current=page]:font-medium motion-reduce:transition-none"
                        search={{ intakeId: draft.id }}
                        title={`${draft.title} (${statusLabel})`}
                        to="/new"
                      >
                        <DraftStatusIcon status={status} />
                        <span className="min-w-0 flex-1 truncate">{draft.title}</span>
                        <span className="sr-only">({statusLabel})</span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </nav>

          {pathList ? (
            <dl
              aria-label="Global totals"
              className="border-rule grid grid-cols-[1fr_auto] gap-y-1.5 border-t px-2 pt-3 text-xs"
            >
              <dt className="text-graphite">Total XP</dt>
              <dd className="text-ink text-right font-mono font-medium tracking-normal tabular-nums">
                {totalXp} XP
              </dd>
              <dt className="text-graphite">Streak</dt>
              <dd className="text-ink text-right">
                <span className="font-mono font-medium tracking-normal tabular-nums">
                  {streakCurrent ?? 0}
                </span>{" "}
                {formatWeekUnit(streakCurrent ?? 0)}
              </dd>
            </dl>
          ) : null}

          <Link
            activeOptions={{ exact: true, includeSearch: false }}
            activeProps={{ "aria-current": "page" }}
            className="text-graphite hover:bg-paper hover:text-ink aria-[current=page]:bg-accent-wash aria-[current=page]:border-accent-border aria-[current=page]:text-ink mt-auto flex h-[34px] items-center gap-3 rounded-md border border-transparent px-2 text-sm font-medium no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none"
            to="/settings"
          >
            {({ isActive }) => (
              <>
                <SettingsIcon className={cn("size-4 shrink-0", isActive && "text-accent")} />
                <span>Settings</span>
              </>
            )}
          </Link>
        </div>

        {/* Mobile bottom tab bar */}
        <nav
          aria-label="Primary"
          className={cn(
            "bg-paper border-rule fixed inset-x-0 bottom-0 z-20 grid h-[var(--tabbar)] border-t pb-[env(safe-area-inset-bottom)] md:hidden",
            routePathId ? "grid-cols-4" : "grid-cols-3",
          )}
        >
          <Link
            activeOptions={{ exact: true, includeSearch: false }}
            activeProps={{ "aria-current": "page" }}
            className="text-pencil aria-[current=page]:text-ink relative flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium no-underline"
            to="/"
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="bg-accent pointer-events-none absolute inset-x-3 top-0 h-[2px]"
                    data-slot="mobile-tab-indicator"
                  />
                ) : null}
                <HomeIcon className={cn("size-5 shrink-0", isActive && "text-accent")} />
                <span>Home</span>
              </>
            )}
          </Link>
          {routePathId ? (
            <>
              <Link
                activeOptions={{ exact: true, includeSearch: false }}
                activeProps={{ "aria-current": "page" }}
                className="text-pencil aria-[current=page]:text-ink relative flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium no-underline"
                params={{ pathId: routePathId }}
                to="/paths/$pathId"
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="bg-accent pointer-events-none absolute inset-x-3 top-0 h-[2px]"
                        data-slot="mobile-tab-indicator"
                      />
                    ) : null}
                    <TodayIcon className={cn("size-5 shrink-0", isActive && "text-accent")} />
                    <span>Today</span>
                  </>
                )}
              </Link>
              <Link
                activeOptions={{ exact: true, includeSearch: false }}
                activeProps={{ "aria-current": "page" }}
                className="text-pencil aria-[current=page]:text-ink relative flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium no-underline"
                params={{ pathId: routePathId }}
                to="/paths/$pathId/plan"
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="bg-accent pointer-events-none absolute inset-x-3 top-0 h-[2px]"
                        data-slot="mobile-tab-indicator"
                      />
                    ) : null}
                    <PathIcon className={cn("size-5 shrink-0", isActive && "text-accent")} />
                    <span>Path</span>
                  </>
                )}
              </Link>
            </>
          ) : (
            <Link
              activeOptions={{ exact: true, includeSearch: false }}
              activeProps={{ "aria-current": "page" }}
              className="text-pencil aria-[current=page]:text-ink relative flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium no-underline"
              to="/new"
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="bg-accent pointer-events-none absolute inset-x-3 top-0 h-[2px]"
                      data-slot="mobile-tab-indicator"
                    />
                  ) : null}
                  <PlusIcon className={cn("size-5 shrink-0", isActive && "text-accent")} />
                  <span>New Path</span>
                </>
              )}
            </Link>
          )}
          <Link
            activeOptions={{ exact: true, includeSearch: false }}
            activeProps={{ "aria-current": "page" }}
            className="text-pencil aria-[current=page]:text-ink relative flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium no-underline"
            to="/settings"
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="bg-accent pointer-events-none absolute inset-x-3 top-0 h-[2px]"
                    data-slot="mobile-tab-indicator"
                  />
                ) : null}
                <SettingsIcon className={cn("size-5 shrink-0", isActive && "text-accent")} />
                <span>Settings</span>
              </>
            )}
          </Link>
        </nav>
      </aside>

      {/* Mobile Paths switcher slide-down sheet */}
      <Dialog onOpenChange={setMobilePathsOpen} open={mobilePathsOpen}>
        <DialogPortal>
          <DialogOverlay className="md:hidden" />
          <DialogPrimitive.Content
            className="top-sheet-surface bg-paper text-ink border-rule-strong fixed inset-x-0 top-0 z-50 max-h-[80dvh] overflow-y-auto overscroll-contain border-b px-4 pt-3 pb-5 md:hidden"
            data-slot="mobile-path-sheet"
          >
            <div className="border-rule mb-3 flex items-center justify-between gap-2 border-b pb-2.5">
              <div>
                <DialogTitle className="text-ink text-base font-semibold">Switch Path</DialogTitle>
                <DialogDescription className="sr-only">
                  Choose an active Path or start a new Path.
                </DialogDescription>
              </div>
              <DialogClose
                aria-label="Close Path switcher"
                className="text-graphite hover:bg-paper-2 hover:text-ink grid size-[var(--hit)] cursor-pointer place-items-center rounded-md border-0 bg-transparent transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                type="button"
              >
                <svg
                  aria-hidden="true"
                  className="size-4"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.6}
                  viewBox="0 0 24 24"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </DialogClose>
            </div>
            <nav aria-label="Switch Path" className="flex flex-col gap-1">
              {activePaths.map((item) => {
                const percent = item.total > 0 ? Math.round((item.done / item.total) * 100) : 0;
                const isSelected = item.id === routePathId;
                return (
                  <Link
                    key={item.id}
                    aria-current={isSelected ? "page" : undefined}
                    className={cn(
                      "flex min-h-[var(--hit)] flex-col justify-center gap-1.5 rounded-md border px-2.5 py-2 text-sm no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                      isSelected
                        ? "bg-accent-wash border-accent-border text-ink font-medium"
                        : "text-graphite hover:bg-paper-2 border-transparent",
                    )}
                    onClick={() => {
                      setMobilePathsOpen(false);
                    }}
                    params={{ pathId: item.id }}
                    to="/paths/$pathId"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate">{item.title}</span>
                      <span className="text-pencil shrink-0 font-mono text-xs tabular-nums">
                        {item.done}/{item.total}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="bg-rule block h-[2px] w-full overflow-hidden rounded-[1px]"
                    >
                      <span className="bg-accent block h-full" style={{ width: `${percent}%` }} />
                    </span>
                  </Link>
                );
              })}
              {draftPaths.length > 0 ? (
                <div
                  className={cn(
                    "flex flex-col gap-1",
                    activePaths.length > 0 && "border-rule mt-2 border-t pt-2.5",
                  )}
                >
                  <div className="text-pencil px-2.5 pb-0.5 text-xs font-medium">Drafts</div>
                  {draftPaths.map((draft) => {
                    const status = getDraftNavStatus(draft);
                    const statusLabel = getDraftStatusLabel(status);
                    return (
                      <Link
                        key={draft.id}
                        activeOptions={{ exact: true, includeSearch: true }}
                        activeProps={{ "aria-current": "page" }}
                        className="text-graphite hover:bg-paper-2 hover:text-ink aria-[current=page]:bg-accent-wash aria-[current=page]:border-accent-border aria-[current=page]:text-ink flex min-h-[var(--hit)] items-center gap-2.5 rounded-md border border-transparent px-2.5 py-2 text-sm no-underline transition-[color,background-color,border-color] duration-[var(--t-press)] ease-out aria-[current=page]:font-medium motion-reduce:transition-none"
                        onClick={() => {
                          setMobilePathsOpen(false);
                        }}
                        search={{ intakeId: draft.id }}
                        to="/new"
                      >
                        <DraftStatusIcon status={status} />
                        <span className="min-w-0 flex-1 truncate">{draft.title}</span>
                        <span
                          className={cn(
                            "shrink-0 text-xs",
                            status === "failed" ? "text-alarm font-medium" : "text-pencil",
                          )}
                        >
                          {statusLabel}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ) : null}
              <Link
                className="text-graphite hover:bg-paper-2 hover:text-ink border-rule mt-2 flex min-h-[var(--hit)] items-center gap-2 border-t px-2.5 pt-2 text-sm font-medium no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                onClick={() => {
                  setMobilePathsOpen(false);
                }}
                to="/new"
              >
                <PlusIcon className="size-4 shrink-0" />
                <span>New Path</span>
              </Link>
            </nav>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>

      <QuickSwitcher
        draftPaths={draftPaths}
        onOpenChange={setQuickSwitcherOpen}
        open={quickSwitcherOpen}
      />

      <div
        ref={contentRef}
        className="relative min-w-0 flex-1 overflow-x-clip pb-[calc(var(--tabbar)+var(--s-10)+env(safe-area-inset-bottom))] md:pb-12"
        data-slot="app-shell-main"
        id="main-content"
        tabIndex={-1}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[340px] max-h-full overflow-hidden"
          data-slot="app-canvas-backdrop"
        >
          <div className="kora-app-canvas-glow absolute inset-0" />
          <div className="kora-app-canvas-grid absolute inset-0" />
        </div>
        <div
          className="relative mx-auto max-w-[calc(var(--column)+var(--ledger)+48px+64px)] px-4 pt-5 md:px-8 md:pt-10"
          data-slot="app-shell-inner"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

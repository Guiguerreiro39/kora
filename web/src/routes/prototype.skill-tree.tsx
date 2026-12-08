// THROWAWAY PROTOTYPE (#98): Zero-backend preview route for `/prototype/skill-tree?variant=A|B|C`.
// Wraps SkillTreePrototype in a static Kora AppShell frame + PathTabs header with no auth or API dependency.

import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { SkillTreePrototype } from "@/features/progress/ui/prototype/skill-tree-prototype";
import type { SkillTreeVariantKey } from "@/features/progress/ui/prototype/skill-tree-prototype-data";
import { cn } from "@/shared/lib/utils";
import { Wordmark } from "@/shared/ui/wordmark";

export interface PrototypeSkillTreeSearch {
  variant?: SkillTreeVariantKey;
}

function parseVariant(value: unknown): SkillTreeVariantKey {
  if (value === "B" || value === "C") {
    return value;
  }
  return "A";
}

const MOCK_SIDEBAR_PATHS = [
  { id: "path-webapp", title: "Web Application Security", done: 5, total: 19 },
  { id: "path-cloud", title: "Cloud & Container Security", done: 3, total: 10 },
  { id: "path-net", title: "Network Fundamentals", done: 3, total: 8 },
] as const;

export const Route = createFileRoute("/prototype/skill-tree")({
  validateSearch: (search: Record<string, unknown>): PrototypeSkillTreeSearch => ({
    variant: parseVariant(search.variant),
  }),
  component: PrototypeSkillTreeRoute,
});

function PrototypeSkillTreeRoute() {
  const { variant = "A" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [snapshot, setSnapshot] = React.useState({
    pathTitle: "Web Application Security",
    done: 5,
    total: 19,
  });

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col md:flex-row">
      {/* Static Kora AppShell Sidebar (desktop) & Top Bar + Bottom Tabbar (mobile) */}
      <aside className="bg-paper border-rule md:bg-paper-2 sticky top-0 z-10 flex h-[52px] items-center justify-between gap-2 border-b px-4 md:h-dvh md:w-[var(--sidebar)] md:shrink-0 md:flex-col md:items-stretch md:justify-start md:gap-5 md:self-start md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="flex min-w-0 items-center gap-2 md:block">
          <Wordmark />
          <span className="border-rule text-pencil truncate rounded-md border px-2 py-0.5 text-xs md:hidden">
            {snapshot.pathTitle}
          </span>
        </div>

        <span className="shrink-0 font-mono text-sm font-medium tracking-normal tabular-nums md:hidden">
          450 XP
        </span>

        {/* Desktop sidebar navigation */}
        <div className="hidden md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-4">
          <div className="bg-paper border-rule text-pencil flex h-9 w-full items-center justify-between gap-2 rounded-md border px-2.5 text-sm">
            <span>Search…</span>
            <kbd className="font-mono text-xs font-medium">⌘&nbsp;K</kbd>
          </div>

          <nav aria-label="Paths" className="flex min-h-0 flex-1 flex-col gap-1">
            {MOCK_SIDEBAR_PATHS.map((item, idx) => {
              const selected = idx === 0;
              const done = selected ? snapshot.done : item.done;
              const total = selected ? snapshot.total : item.total;
              const title = selected ? snapshot.pathTitle : item.title;
              const percent = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex flex-col gap-1.5 rounded-md px-2 py-2 text-sm",
                    selected ? "bg-rule text-ink font-medium" : "text-graphite",
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate">{title}</span>
                    <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                      {done}/{total}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="bg-paper block h-[2px] w-full overflow-hidden rounded-[1px]"
                  >
                    <span className="bg-accent block h-full" style={{ width: `${percent}%` }} />
                  </span>
                </div>
              );
            })}
          </nav>

          <dl className="border-rule grid grid-cols-[1fr_auto] gap-y-1.5 border-t px-2 pt-3 text-xs">
            <dt className="text-graphite">Total XP</dt>
            <dd className="text-ink text-right font-mono font-medium tabular-nums">450 XP</dd>
            <dt className="text-graphite">Streak</dt>
            <dd className="text-ink text-right">
              <span className="font-mono font-medium tabular-nums">3</span> weeks
            </dd>
          </dl>

          <div className="text-graphite mt-auto flex h-[34px] items-center gap-3 px-2 text-sm font-medium">
            <span>Settings</span>
          </div>
        </div>

        {/* Mobile bottom tab bar */}
        <nav
          aria-label="Primary"
          className="bg-paper border-rule fixed inset-x-0 bottom-0 z-20 grid h-[var(--tabbar)] grid-cols-4 border-t pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {(["Today", "Path", "Badges", "Settings"] as const).map((label, idx) => (
            <div
              key={label}
              className={cn(
                "flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium",
                idx === 1 ? "text-ink" : "text-pencil",
              )}
            >
              <span
                className={cn("size-1.5 rounded-full", idx === 1 ? "bg-accent" : "bg-transparent")}
              />
              <span>{label}</span>
            </div>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1 pb-[calc(var(--tabbar)+var(--s-16)+env(safe-area-inset-bottom))] md:pb-12">
        <div className="mx-auto max-w-[calc(var(--column)+var(--ledger)+48px+64px)] px-4 pt-5 md:px-8 md:pt-10">
          {/* Static Kora PathTabs header */}
          <header className="border-rule mb-6 min-w-0 border-b">
            <nav
              aria-label="Path views"
              className="scroll-fade-x -mb-px flex min-w-0 items-center gap-6 overflow-x-auto"
            >
              <span className="text-graphite relative flex min-h-[var(--hit)] shrink-0 items-center gap-2 pb-2.5 text-sm font-medium whitespace-nowrap md:min-h-0">
                Today
              </span>
              <span
                aria-current="page"
                className="text-ink relative flex min-h-[var(--hit)] shrink-0 items-center gap-2 pb-2.5 text-sm font-medium whitespace-nowrap md:min-h-0"
              >
                <span>Path</span>
                <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                  {snapshot.done}/{snapshot.total}
                </span>
                <span
                  aria-hidden="true"
                  className="bg-accent pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
                />
              </span>
              <span className="text-graphite relative flex min-h-[var(--hit)] shrink-0 items-center gap-2 pb-2.5 text-sm font-medium whitespace-nowrap md:min-h-0">
                Badges{" "}
                <span className="text-pencil font-mono text-xs font-medium tabular-nums">1/7</span>
              </span>
              <span className="text-graphite relative flex min-h-[var(--hit)] shrink-0 items-center gap-2 pb-2.5 text-sm font-medium whitespace-nowrap md:min-h-0">
                Notes
              </span>
            </nav>
          </header>

          <main className="min-w-0 flex-1">
            <SkillTreePrototype
              onSnapshotChange={setSnapshot}
              onVariantChange={(nextVariant) => {
                void navigate({
                  search: { variant: nextVariant },
                  replace: true,
                });
              }}
              variant={variant}
            />
          </main>
        </div>
      </div>
    </div>
  );
}

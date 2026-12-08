// THROWAWAY PROTOTYPE (#95): Zero-backend preview route for `/prototype/step-workspace?variant=A|B|C`.
// Wraps StepWorkspacePrototype in a static Kora AppShell frame with no auth or API dependency.

import { createFileRoute } from "@tanstack/react-router";
import { StepWorkspacePrototype } from "@/features/progress/ui/prototype/step-workspace-prototype";
import {
  MOCK_ACTIVE_PATHS,
  type PrototypeVariantKey,
} from "@/features/progress/ui/prototype/step-workspace-prototype-data";
import { cn } from "@/shared/lib/utils";
import { Wordmark } from "@/shared/ui/wordmark";

export interface PrototypeStepWorkspaceSearch {
  variant?: PrototypeVariantKey;
}

function parseVariant(value: unknown): PrototypeVariantKey {
  if (value === "B" || value === "C") {
    return value;
  }
  return "A";
}

export const Route = createFileRoute("/prototype/step-workspace")({
  validateSearch: (search: Record<string, unknown>): PrototypeStepWorkspaceSearch => ({
    variant: parseVariant(search.variant),
  }),
  component: PrototypeStepWorkspaceRoute,
});

function PrototypeStepWorkspaceRoute() {
  const { variant = "A" } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <div className="bg-paper text-ink flex min-h-dvh flex-col md:flex-row">
      {/* Static Kora AppShell Sidebar (desktop) & Top Bar + Bottom Tabbar (mobile) */}
      <aside className="bg-paper border-rule md:bg-paper-2 sticky top-0 z-10 flex h-[52px] items-center justify-between gap-2 border-b px-4 md:h-dvh md:w-[var(--sidebar)] md:shrink-0 md:flex-col md:items-stretch md:justify-start md:gap-5 md:self-start md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="flex min-w-0 items-center gap-2 md:block">
          <Wordmark />
          <span className="border-rule text-pencil rounded-md border px-2 py-0.5 text-xs md:hidden">
            Web Application Security
          </span>
        </div>

        <span className="font-mono text-sm font-medium tracking-normal tabular-nums md:hidden">
          450 XP
        </span>

        {/* Desktop sidebar navigation */}
        <div className="hidden md:flex md:min-h-0 md:flex-1 md:flex-col md:gap-4">
          <div className="bg-paper border-rule text-pencil flex h-9 w-full items-center justify-between gap-2 rounded-md border px-2.5 text-sm">
            <span>Search…</span>
            <kbd className="font-mono text-xs font-medium">⌘&nbsp;K</kbd>
          </div>

          <nav aria-label="Paths" className="flex min-h-0 flex-1 flex-col gap-1">
            {MOCK_ACTIVE_PATHS.map((item, idx) => {
              const selected = idx === 0;
              const percent = Math.round((item.done / item.total) * 100);
              return (
                <div
                  className={cn(
                    "flex flex-col gap-1.5 rounded-md px-2 py-2 text-sm",
                    selected ? "bg-rule text-ink font-medium" : "text-graphite",
                  )}
                  key={item.id}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate">{item.title}</span>
                    <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                      {item.done}/{item.total}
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
              className={cn(
                "flex min-h-[var(--hit)] flex-col items-center justify-center gap-[3px] text-xs font-medium",
                idx === 1 ? "text-ink" : "text-pencil",
              )}
              key={label}
            >
              <span
                className={cn("size-1.5 rounded-full", idx === 1 ? "bg-accent" : "bg-transparent")}
              />
              <span>{label}</span>
            </div>
          ))}
        </nav>
      </aside>

      <div
        className={cn(
          "min-w-0 flex-1 md:pb-12",
          variant === "C"
            ? "pb-[calc(var(--tabbar)+var(--s-16)+var(--s-10)+env(safe-area-inset-bottom))]"
            : "pb-[calc(var(--tabbar)+var(--s-16)+env(safe-area-inset-bottom))]",
        )}
      >
        <div
          className={cn(
            "mx-auto px-4 pt-5 md:px-8 md:pt-10",
            variant === "C"
              ? "max-w-[1160px]"
              : "max-w-[calc(var(--column)+var(--ledger)+48px+64px)]",
          )}
        >
          <StepWorkspacePrototype
            onVariantChange={(nextVariant) => {
              void navigate({
                search: { variant: nextVariant },
                replace: true,
              });
            }}
            variant={variant}
          />
        </div>
      </div>
    </div>
  );
}

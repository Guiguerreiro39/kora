import { m, useReducedMotion } from "motion/react";
import * as React from "react";
import { LANDING_STAGES, type LandingStageId } from "@/features/landing/model/landing-content";
import { cn } from "@/shared/lib/utils";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

function nextStageIndexForKey(key: string, currentIndex: number, length: number): number | null {
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return (currentIndex + 1) % length;
    case "ArrowUp":
    case "ArrowLeft":
      return (currentIndex - 1 + length) % length;
    case "Home":
      return 0;
    case "End":
      return length - 1;
    default:
      return null;
  }
}

function HairlineCheckIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

function IntakeStageVisual() {
  return (
    <div className="divide-rule grid grid-cols-1 divide-y lg:grid-cols-12 lg:divide-x lg:divide-y-0">
      <div className="space-y-4 pb-6 lg:col-span-6 lg:pr-6 lg:pb-0">
        <p className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em]">
          Intake dialogue
        </p>

        <div className="border-rule divide-rule divide-y border-t">
          <div className="py-3.5">
            <p className="text-pencil text-sm font-medium">Learner</p>
            <p className="text-ink mt-1 text-sm text-pretty">
              I write Go services at work and want to understand how PostgreSQL plans and indexes
              production queries.
            </p>
          </div>
          <div className="py-3.5">
            <p className="text-accent text-sm font-medium">Kora</p>
            <p className="text-graphite mt-1 text-sm text-pretty">
              Are you focused on query diagnostics and MVCC behavior, or building storage internals
              from scratch? How many hours a week can you commit?
            </p>
          </div>
          <div className="pt-3.5">
            <p className="text-pencil text-sm font-medium">Learner</p>
            <p className="text-ink mt-1 text-sm text-pretty">
              Production tuning and lock contention. About{" "}
              <span className="font-mono font-medium tabular-nums">4</span> hours a week over{" "}
              <span className="font-mono font-medium tabular-nums">6</span> weeks.
            </p>
          </div>
        </div>
      </div>

      <div className="pt-6 lg:col-span-6 lg:pt-0 lg:pl-6">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em]">
            Intake Brief
          </p>
          <span className="text-accent text-sm font-medium">Scope ready</span>
        </div>

        <dl className="border-rule divide-rule mt-3 divide-y border-y text-sm">
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-3">
            <dt className="text-pencil">Topic</dt>
            <dd className="text-ink font-medium text-pretty">SQL &amp; Database Internals</dd>
          </div>
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-3">
            <dt className="text-pencil">Baseline</dt>
            <dd className="text-graphite text-pretty">Go backend engineer, daily SQL user</dd>
          </div>
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-3">
            <dt className="text-pencil">Horizon</dt>
            <dd className="text-graphite text-pretty">
              <span className="text-ink font-mono font-medium tabular-nums">6</span> weeks at{" "}
              <span className="text-ink font-mono font-medium tabular-nums">4</span> hrs/week
            </dd>
          </div>
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-3">
            <dt className="text-pencil">Depth</dt>
            <dd className="text-graphite text-pretty">
              EXPLAIN diagnostics, indexes, and MVCC locks
            </dd>
          </div>
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3 py-3">
            <dt className="text-pencil">Out of scope</dt>
            <dd className="text-graphite text-pretty">Writing a custom SQL parser</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function DraftPathStageVisual() {
  const [graphMode, setGraphMode] = React.useState<"branching" | "linear">("branching");

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em]">
          Multi-pass Draft Path ledger
        </p>
        <span className="text-pencil text-sm">Verified before start</span>
      </div>

      <ol className="border-rule divide-rule mt-3 list-none divide-y border-y p-0 text-sm">
        <li className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-ink inline-flex items-center gap-2 font-medium">
            <HairlineCheckIcon className="text-accent" />
            Blueprint planned
          </span>
          <span className="text-graphite whitespace-nowrap">
            <span className="text-ink font-mono font-medium tabular-nums">4</span> Chapters
          </span>
        </li>
        <li className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-ink inline-flex items-center gap-2 font-medium">
            <HairlineCheckIcon className="text-accent" />
            Chapters expanded
          </span>
          <span className="text-graphite whitespace-nowrap">
            <span className="text-ink font-mono font-medium tabular-nums">4/4</span> ready
          </span>
        </li>
        <li className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-ink inline-flex items-center gap-2 font-medium">
            <HairlineCheckIcon className="text-accent" />
            Resources verified
          </span>
          <span className="text-graphite whitespace-nowrap">
            <span className="text-ink font-mono font-medium tabular-nums">14/16</span> links checked
          </span>
        </li>
        <li className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-graphite inline-flex items-center gap-2">
            <HairlineCheckIcon className="text-pencil" />
            Dead links dropped
          </span>
          <span className="text-pencil whitespace-nowrap">
            <span className="text-ink font-mono font-medium tabular-nums">2</span> replaced
          </span>
        </li>
      </ol>

      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-ink text-sm font-semibold">Path structure preview</p>
          <fieldset className="border-0 p-0">
            <legend className="sr-only">Draft Path structure mode</legend>
            <div className="border-rule-strong divide-rule inline-grid grid-cols-2 divide-x rounded-md border">
              <button
                aria-pressed={graphMode === "branching"}
                className={cn(
                  "min-h-[var(--hit)] cursor-pointer px-3 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out first:rounded-l-[5px] last:rounded-r-[5px] motion-reduce:transition-none md:min-h-9",
                  graphMode === "branching"
                    ? "bg-accent-wash text-accent"
                    : "bg-paper text-graphite hover:bg-paper-2 hover:text-ink",
                )}
                onClick={() => {
                  setGraphMode("branching");
                }}
                type="button"
              >
                Branching
              </button>
              <button
                aria-pressed={graphMode === "linear"}
                className={cn(
                  "min-h-[var(--hit)] cursor-pointer px-3 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out first:rounded-l-[5px] last:rounded-r-[5px] motion-reduce:transition-none md:min-h-9",
                  graphMode === "linear"
                    ? "bg-accent-wash text-accent"
                    : "bg-paper text-graphite hover:bg-paper-2 hover:text-ink",
                )}
                onClick={() => {
                  setGraphMode("linear");
                }}
                type="button"
              >
                Linear
              </button>
            </div>
          </fieldset>
        </div>

        {graphMode === "branching" ? (
          <div className="border-rule divide-rule mt-3 divide-y border-y text-sm">
            <div className="flex items-baseline justify-between gap-3 py-3">
              <div>
                <span className="text-accent font-medium">Prerequisite</span>
                <p className="text-ink mt-0.5 font-semibold">
                  Chapter <span className="font-mono tabular-nums">1</span>: Heap &amp; B-Tree
                  Storage
                </p>
              </div>
              <span className="text-pencil whitespace-nowrap">
                <span className="text-ink font-mono font-medium tabular-nums">4</span> Steps
              </span>
            </div>

            <div className="divide-rule grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="py-3 sm:pr-4">
                <span className="text-pencil">Branch A</span>
                <p className="text-ink mt-0.5 font-semibold">
                  Chapter <span className="font-mono tabular-nums">2</span>: Query Planner &amp;
                  Cost Model
                </p>
                <p className="text-graphite mt-0.5">
                  <span className="text-ink font-mono font-medium tabular-nums">4</span> Steps
                </p>
              </div>
              <div className="py-3 sm:pl-4">
                <span className="text-pencil">Branch B</span>
                <p className="text-ink mt-0.5 font-semibold">
                  Chapter <span className="font-mono tabular-nums">3</span>: MVCC &amp; Isolation
                  Levels
                </p>
                <p className="text-graphite mt-0.5">
                  <span className="text-ink font-mono font-medium tabular-nums">3</span> Steps
                </p>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-3 py-3">
              <div>
                <span className="text-pencil">Unlocks after Chapters 2 &amp; 3</span>
                <p className="text-graphite mt-0.5 font-semibold">
                  Chapter <span className="font-mono tabular-nums">4</span>: Locking &amp;
                  Production Tuning
                </p>
              </div>
              <span className="text-pencil whitespace-nowrap">
                <span className="font-mono font-medium tabular-nums">4</span> Steps
              </span>
            </div>
          </div>
        ) : (
          <ol className="border-rule divide-rule mt-3 list-none divide-y border-y p-0 text-sm">
            {[
              { ch: "1", title: "Heap & B-Tree Storage", steps: "4", state: "Unlocked first" },
              {
                ch: "2",
                title: "Query Planner & Cost Model",
                steps: "4",
                state: "After Chapter 1",
              },
              { ch: "3", title: "MVCC & Isolation Levels", steps: "3", state: "After Chapter 2" },
              {
                ch: "4",
                title: "Locking & Production Tuning",
                steps: "4",
                state: "After Chapter 3",
              },
            ].map((row) => (
              <li key={row.ch} className="flex items-baseline justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <span className="text-ink font-semibold">
                    Chapter <span className="font-mono tabular-nums">{row.ch}</span>: {row.title}
                  </span>
                  <span className="text-pencil ml-2">{row.state}</span>
                </div>
                <span className="text-pencil whitespace-nowrap">
                  <span className="text-ink font-mono font-medium tabular-nums">{row.steps}</span>{" "}
                  Steps
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function StepWorkspaceStageVisual() {
  const [railTab, setRailTab] = React.useState<"tutor" | "notes">("tutor");

  return (
    <div className="divide-rule grid grid-cols-1 divide-y lg:grid-cols-12 lg:divide-x lg:divide-y-0">
      <div className="pb-6 lg:col-span-7 lg:pr-6 lg:pb-0">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-pencil">
            Chapter <span className="text-ink font-mono font-medium tabular-nums">2</span>, Step{" "}
            <span className="text-ink font-mono font-medium tabular-nums">3</span>
          </span>
          <span className="text-accent font-medium">
            +<span className="font-mono tabular-nums">50</span> XP
          </span>
        </div>

        <p className="text-ink mt-1.5 text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance">
          Index-only scans and visibility maps
        </p>

        <div className="border-rule mt-4 border-t pt-3.5">
          <p className="text-pencil text-sm font-medium">Study Brief</p>
          <p className="text-graphite mt-1 text-sm text-pretty">
            Trace when PostgreSQL resolves a query straight from a covering B-tree index and why
            autovacuum keeps visibility map bits current.
          </p>
        </div>

        <div className="border-rule mt-4 border-t pt-3.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-ink font-semibold">Study Guide</span>
            <span className="text-accent font-medium">Ready to read</span>
          </div>
          <p className="text-graphite mt-1 text-sm text-pretty">
            Worked EXPLAIN (ANALYZE, BUFFERS) walkthrough covering heap fetches, INCLUDE columns,
            and visibility map refresh thresholds.
          </p>
        </div>

        <div className="border-rule mt-4 flex items-baseline justify-between gap-3 border-t pt-3.5 text-sm">
          <span className="text-ink font-medium">PostgreSQL Docs: Index-Only Scans</span>
          <span className="text-pencil shrink-0">postgresql.org</span>
        </div>
      </div>

      <div className="pt-6 lg:col-span-5 lg:pt-0 lg:pl-6">
        <fieldset className="border-0 p-0">
          <legend className="sr-only">Companion rail view</legend>
          <div className="border-rule flex items-center gap-4 border-b">
            <button
              aria-pressed={railTab === "tutor"}
              className={cn(
                "-mb-px min-h-[var(--hit)] cursor-pointer border-b-2 pb-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9",
                railTab === "tutor"
                  ? "border-accent text-ink"
                  : "border-transparent text-graphite hover:text-ink",
              )}
              onClick={() => {
                setRailTab("tutor");
              }}
              type="button"
            >
              Tutor
            </button>
            <button
              aria-pressed={railTab === "notes"}
              className={cn(
                "-mb-px min-h-[var(--hit)] cursor-pointer border-b-2 pb-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-9",
                railTab === "notes"
                  ? "border-accent text-ink"
                  : "border-transparent text-graphite hover:text-ink",
              )}
              onClick={() => {
                setRailTab("notes");
              }}
              type="button"
            >
              Notes
            </button>
          </div>
        </fieldset>

        {railTab === "tutor" ? (
          <div className="mt-4 space-y-3.5 text-sm">
            <div className="border-rule border-b pb-3.5">
              <p className="text-pencil font-medium">Learner</p>
              <p className="text-ink mt-1 text-pretty">
                Why did Heap Fetches stay non-zero right after I added an INCLUDE column?
              </p>
            </div>
            <div>
              <p className="text-accent font-medium">Step Tutor</p>
              <p className="text-graphite mt-1 text-pretty">
                The index has all columns, but PostgreSQL still checks tuple visibility when a page
                is not marked all-visible. Which background process flips that visibility bit?
              </p>
            </div>
            <p className="text-pencil border-rule border-t pt-3">
              Grounded in your Study Guide and Notes. Isolated from Quiz answers.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3 text-sm">
            <div className="bg-paper-2 rounded-md p-3.5">
              <p className="text-ink font-medium">Visibility map rule</p>
              <p className="text-graphite mt-1.5 text-pretty">
                An index-only scan still hits the heap for modified pages until vacuum marks them
                all-visible. Always verify Heap Fetches in EXPLAIN BUFFERS.
              </p>
            </div>
            <p className="text-pencil">Saved to Step Notes and included in Chapter Summary.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function MasteryStageVisual() {
  return (
    <div className="space-y-5">
      <div className="bg-accent-wash rounded-md p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="text-accent font-semibold">Quiz passed</span>
          <div className="flex items-center gap-3 whitespace-nowrap">
            <span className="text-ink font-mono font-medium tabular-nums">4/4</span>
            <span className="text-accent font-medium">
              +<span className="font-mono tabular-nums">50</span> XP
            </span>
          </div>
        </div>
        <p className="text-ink mt-2 text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-pretty">
          Completion recorded and Chapter 4 unlocked
        </p>
        <p className="text-graphite mt-1 text-sm text-pretty">
          All Prerequisite Chapters for Locking &amp; Production Tuning are now complete.
        </p>
      </div>

      <div className="border-rule border-t pt-4">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-ink font-semibold">Chapter 2: Query Planner &amp; Cost Model</span>
          <span className="text-graphite font-mono font-medium tabular-nums">4/4</span>
        </div>
        <div
          aria-label="Chapter 2 progress: 4 of 4 Steps complete"
          className="mt-2.5 grid h-2 grid-cols-4 gap-[3px]"
          role="img"
        >
          <span className="bg-accent rounded-[1px]" />
          <span className="bg-accent rounded-[1px]" />
          <span className="bg-accent rounded-[1px]" />
          <span className="bg-accent rounded-[1px]" />
        </div>
      </div>

      <div className="border-rule border-t pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-ink text-[16px] leading-[26px] font-semibold tracking-[-0.01em]">
            Chapter Summary
          </p>
          <span className="text-pencil text-sm">
            Distilled from <span className="text-ink font-mono font-medium tabular-nums">4</span>{" "}
            Steps &amp; your Notes
          </span>
        </div>

        <ul className="border-rule divide-rule mt-3 list-none divide-y border-t p-0 text-sm">
          <li className="text-graphite py-3 text-pretty">
            <span className="text-ink font-medium">Planner calibration: </span>
            Row estimates rely on pg_statistic histograms and physical correlation; stale statistics
            push index scans back to sequential scans.
          </li>
          <li className="text-graphite pt-3 text-pretty">
            <span className="text-ink font-medium">From your Notes: </span>
            Confirm zero Heap Fetches in EXPLAIN (ANALYZE, BUFFERS) after vacuum before trusting a
            covering index in production.
          </li>
        </ul>
      </div>
    </div>
  );
}

function StageVisual({ stageId }: { stageId: LandingStageId }) {
  switch (stageId) {
    case "intake":
      return <IntakeStageVisual />;
    case "draft-path":
      return <DraftPathStageVisual />;
    case "step-workspace":
      return <StepWorkspaceStageVisual />;
    case "mastery":
      return <MasteryStageVisual />;
  }
}

export function LandingStages() {
  const headingId = React.useId();
  const baseId = React.useId();
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const shouldReduceMotion = Boolean(useReducedMotion());

  const activeStage = LANDING_STAGES[selectedIndex] ?? LANDING_STAGES[0];
  if (!activeStage) return null;

  const panelId = `${baseId}-stage-panel`;
  const activeTabId = `${baseId}-stage-tab-${activeStage.id}`;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = nextStageIndexForKey(event.key, index, LANDING_STAGES.length);
    if (nextIndex === null) return;
    event.preventDefault();
    setSelectedIndex(nextIndex);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <section
      aria-labelledby={headingId}
      className="border-rule scroll-mt-20 border-t"
      data-slot="landing-stages"
      id="how-it-works"
    >
      <div className="mx-auto w-full max-w-[1120px] px-4 py-16 md:px-8 md:py-24">
        <div className="max-w-[60ch]">
          <h2
            className="text-ink max-w-[24ch] text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.03em] text-balance"
            id={headingId}
          >
            From a rough topic to verified mastery
          </h2>
          <p className="text-graphite mt-4 text-[16px] leading-[26px] font-normal text-pretty">
            Every Kora Path moves through four focused stages so you spend your time studying
            instead of organizing tabs.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 md:mt-12 md:grid-cols-12 md:items-start md:gap-10">
          <div
            aria-label="Four stages of a Kora Path"
            aria-orientation="vertical"
            className="border-rule divide-rule divide-y border-y md:col-span-5"
            role="tablist"
          >
            {LANDING_STAGES.map((stage, index) => {
              const isSelected = index === selectedIndex;
              return (
                <button
                  key={stage.id}
                  ref={(element) => {
                    tabRefs.current[index] = element;
                  }}
                  aria-controls={panelId}
                  aria-selected={isSelected}
                  className={cn(
                    "group relative block min-h-[var(--hit)] w-full cursor-pointer px-4 py-5 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                    isSelected ? "bg-accent-wash" : "bg-paper hover:bg-paper-2",
                  )}
                  id={`${baseId}-stage-tab-${stage.id}`}
                  onClick={() => {
                    setSelectedIndex(index);
                  }}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  role="tab"
                  tabIndex={isSelected ? 0 : -1}
                  type="button"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "block text-[16px] leading-[26px] font-semibold tracking-[-0.01em] text-balance transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
                        isSelected ? "text-accent" : "text-ink group-hover:text-ink",
                      )}
                    >
                      {stage.title}
                    </span>
                    {isSelected ? (
                      <m.span
                        aria-hidden="true"
                        className="bg-accent inline-block size-1.5 shrink-0 rounded-full"
                        layoutId={shouldReduceMotion ? undefined : "landing-stage-indicator"}
                        transition={
                          shouldReduceMotion
                            ? { duration: 0 }
                            : { duration: 0.2, ease: KORA_EASE_OUT }
                        }
                      />
                    ) : null}
                  </span>
                  <span className="text-graphite mt-1.5 block text-[16px] leading-[26px] font-normal text-pretty">
                    {stage.description}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            aria-labelledby={activeTabId}
            className="border-rule bg-paper border p-5 md:col-span-7 md:p-7"
            id={panelId}
            role="tabpanel"
          >
            <m.div
              key={activeStage.id}
              animate={{ opacity: 1, y: 0 }}
              initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
              transition={
                shouldReduceMotion ? { duration: 0.12 } : { duration: 0.2, ease: KORA_EASE_OUT }
              }
            >
              <StageVisual stageId={activeStage.id} />
            </m.div>
          </div>
        </div>
      </div>
    </section>
  );
}

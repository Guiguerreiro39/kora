import * as React from "react";
import type {
  BlueprintRetryReasonData,
  ChapterRepairReasonData,
  GenerationChapterStatusData,
  IntakeBriefData,
  IntakeGenerationProgressData,
} from "@/features/intakes/api/intakes";
import { IntakeBriefPanel } from "@/features/intakes/ui/intake-brief-panel";
import { cn } from "@/shared/lib/utils";
import { DraftingFrame } from "@/shared/ui/drafting-frame";
import { Spinner, ThinkingDots } from "@/shared/ui/loader";

export interface IntakeSpinnerProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function IntakeSpinner({ size = "sm", className }: IntakeSpinnerProps) {
  const tone = className?.includes("text-current")
    ? "current"
    : className?.includes("text-graphite")
      ? "graphite"
      : "accent";
  return <Spinner className={className} size={size} tone={tone} />;
}

export interface IntakeThinkingIndicatorProps {
  label?: string;
  className?: string;
}

export function IntakeThinkingIndicator({
  label = "Kora is thinking",
  className,
}: IntakeThinkingIndicatorProps) {
  return (
    <ThinkingDots
      aria-label={label}
      className={cn("py-1.5", className)}
      data-slot="intake-thinking-indicator"
    />
  );
}

export type DraftGenerationStage =
  | "planning_blueprint"
  | "expanding_chapters"
  | "verifying_resources"
  | "repairing_chapters";

const GENERATION_STAGE_LABELS: Record<DraftGenerationStage, string> = {
  planning_blueprint: "Planning blueprint & prerequisites",
  expanding_chapters: "Expanding Chapters & Study Briefs",
  verifying_resources: "Verifying Resource links",
  repairing_chapters: "Repairing Chapter links",
};

export const DRAFT_GENERATING_STEPS = [
  { key: "planning_blueprint", label: GENERATION_STAGE_LABELS.planning_blueprint },
  { key: "expanding_chapters", label: GENERATION_STAGE_LABELS.expanding_chapters },
  { key: "verifying_resources", label: GENERATION_STAGE_LABELS.verifying_resources },
] as const;

const DRAFT_REPAIR_STEP = {
  key: "repairing_chapters",
  label: GENERATION_STAGE_LABELS.repairing_chapters,
} as const;

const BLUEPRINT_RETRY_EXPLANATIONS: Record<BlueprintRetryReasonData, string> = {
  schema_invalid:
    "Re-planning the Chapter outline because the previous blueprint response was malformed.",
  topology_invalid:
    "Re-planning the Chapter outline to fix invalid prerequisite links between Chapters.",
  readability_invalid:
    "Re-planning the Chapter outline to simplify branching width and keep prerequisites easy to follow.",
  timeout: "Re-planning the Chapter outline after the previous planning request timed out.",
  transient_error: "Re-planning the Chapter outline after a temporary AI service error.",
};

const CHAPTER_REPAIR_EXPLANATIONS: Record<ChapterRepairReasonData, string> = {
  verification_quality:
    "Some Chapters had unreachable or homepage-only links; searching for better Resources and rewriting affected Steps.",
  expansion_failed:
    "Some Chapters failed to expand on the first pass; retrying those Chapters now.",
  mixed:
    "Some Chapters failed expansion or link verification; repairing the affected Chapters now.",
};

const CHAPTER_STATUS_LABELS: Record<GenerationChapterStatusData, string> = {
  pending: "Queued",
  reused: "Reused",
  expanding: "Expanding",
  expanded: "Expanded",
  repairing: "Repairing",
  ready: "Ready",
};

function BlueprintChapterStatusIcon({
  status,
  index,
}: {
  status: GenerationChapterStatusData;
  index: number;
}) {
  if (status === "expanding" || status === "repairing") {
    return <IntakeSpinner className="text-accent shrink-0" size="sm" />;
  }
  if (status === "ready" || status === "expanded") {
    return (
      <svg
        aria-hidden="true"
        className={cn("size-3.5 shrink-0", status === "ready" ? "text-accent" : "text-graphite")}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        viewBox="0 0 24 24"
      >
        <path d="m5 12 5 5L20 7" />
      </svg>
    );
  }
  if (status === "reused") {
    return (
      <svg
        aria-hidden="true"
        className="text-graphite size-3.5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </svg>
    );
  }
  return (
    <span className="text-pencil inline-block w-4 shrink-0 text-center font-mono text-xs tabular-nums">
      {String(index + 1).padStart(2, "0")}
    </span>
  );
}

export interface DraftPathGeneratingViewProps {
  startedAt?: string | null;
  attempts?: number;
  generationStage?: DraftGenerationStage | null;
  chaptersCompleted?: number | null;
  chaptersTotal?: number | null;
  generationProgress?: IntakeGenerationProgressData | null;
  brief?: IntakeBriefData | null;
}

function parseStartedAtMs(startedAt: string | null | undefined, fallbackStartMs: number): number {
  if (startedAt) {
    const parsed = Date.parse(startedAt);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackStartMs;
}

function computeElapsedSeconds(startMs: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - startMs) / 1000));
}

function formatChapterProgress(
  chaptersCompleted: number | null | undefined,
  chaptersTotal: number | null | undefined,
): { completed: number; total: number; label: string } | null {
  if (chaptersTotal == null || chaptersTotal <= 0) {
    return null;
  }
  const completed = Math.max(0, Math.min(chaptersTotal, chaptersCompleted ?? 0));
  return {
    completed,
    total: chaptersTotal,
    label: `${completed} of ${chaptersTotal}`,
  };
}

function formatElapsedSeconds(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function useDraftElapsedSeconds(startedAt?: string | null): {
  elapsedMs: number;
  elapsedSeconds: number;
} {
  const mountMsRef = React.useRef<number>(Date.now());
  const startMs = parseStartedAtMs(startedAt, mountMsRef.current);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  React.useEffect(() => {
    const elapsedTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(elapsedTimer);
    };
  }, []);

  const elapsedMs = Math.max(0, nowMs - startMs);
  return {
    elapsedMs,
    elapsedSeconds: computeElapsedSeconds(startMs, nowMs),
  };
}

export function DraftPathGeneratingView({
  startedAt,
  attempts = 1,
  generationStage,
  chaptersCompleted,
  chaptersTotal,
  generationProgress,
  brief,
}: DraftPathGeneratingViewProps) {
  const { elapsedSeconds } = useDraftElapsedSeconds(startedAt);
  const resolvedStage: DraftGenerationStage = generationStage ?? "planning_blueprint";
  const steps =
    resolvedStage === "repairing_chapters"
      ? [...DRAFT_GENERATING_STEPS, DRAFT_REPAIR_STEP]
      : DRAFT_GENERATING_STEPS;
  const activeStepIndex = Math.max(
    0,
    steps.findIndex((step) => step.key === resolvedStage),
  );
  const currentStep = steps[activeStepIndex] ?? DRAFT_GENERATING_STEPS[0];
  const chapterProgress = formatChapterProgress(chaptersCompleted, chaptersTotal);

  const sourcesFound =
    generationProgress && generationProgress.sourcesFound > 0
      ? generationProgress.sourcesFound
      : null;
  const urlProgress =
    generationProgress && generationProgress.totalUrls != null
      ? {
          verified: generationProgress.verifiedUrls ?? 0,
          total: generationProgress.totalUrls,
          kept: generationProgress.keptUrls,
          dropped: generationProgress.droppedUrls,
        }
      : null;
  const retryReason = generationProgress?.blueprintRetryReason ?? null;
  const repairReason = generationProgress?.repairReason ?? null;
  const repairingChapterCount =
    generationProgress?.repairingChapterCount != null &&
    generationProgress.repairingChapterCount > 0
      ? generationProgress.repairingChapterCount
      : null;
  const blueprintChapters = generationProgress?.chapters ?? [];
  const draftTitle = generationProgress?.draftTitle?.trim() || null;
  const hasBlueprintOutline = Boolean(draftTitle) || blueprintChapters.length > 0;

  const progressSection = (
    <section
      aria-busy="true"
      aria-label="Generating Draft Path"
      className="flex min-h-0 flex-1 items-center justify-center py-6"
      data-slot="draft-path-generating"
    >
      <DraftingFrame
        accentRule
        animate
        className="w-full max-w-[560px] p-5 md:p-6"
        data-slot="draft-path-generating-card"
        draftingGrid
        tone="paper-2"
      >
        <div className="flex items-start gap-3">
          <IntakeSpinner className="text-accent mt-0.5 shrink-0" size="md" />
          <div className="min-w-0">
            <h2 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
              Building your Draft Path…
            </h2>
            <p className="text-graphite mt-1 text-sm text-pretty">
              Turning your Intake conversation into ordered Chapters, Study Briefs, and verified
              Resources.
            </p>
            {attempts > 1 ? (
              <p
                className="text-graphite mt-2 font-mono text-xs font-medium tabular-nums"
                data-slot="draft-path-attempt"
              >
                Attempt {attempts} of 3
              </p>
            ) : null}
            {retryReason ? (
              <p
                className="text-graphite mt-1 text-xs text-pretty"
                data-slot="draft-path-retry-reason"
              >
                {BLUEPRINT_RETRY_EXPLANATIONS[retryReason]}
              </p>
            ) : null}
          </div>
        </div>

        <span aria-live="polite" className="sr-only" role="status">
          {chapterProgress
            ? `${currentStep.label} (${chapterProgress.label} Chapters)`
            : currentStep.label}
        </span>

        <ol className="border-rule mt-5 space-y-2.5 border-t pt-4">
          {steps.map((step, idx) => {
            const isComplete = idx < activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            const stepState = isComplete ? "complete" : isCurrent ? "current" : "pending";

            return (
              <li className="space-y-1 text-sm" data-step-state={stepState} key={step.key}>
                <div className="flex items-center gap-2.5">
                  {isComplete ? (
                    <svg
                      aria-hidden="true"
                      className="text-accent size-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      viewBox="0 0 24 24"
                    >
                      <path d="m5 12 5 5L20 7" />
                    </svg>
                  ) : isCurrent ? (
                    <IntakeSpinner className="text-accent shrink-0" size="sm" />
                  ) : (
                    <span className="text-pencil inline-block w-4 shrink-0 text-center font-mono text-xs tabular-nums">
                      {idx + 1}
                    </span>
                  )}
                  <span
                    className={cn(
                      isCurrent
                        ? "text-ink font-medium"
                        : isComplete
                          ? "text-graphite"
                          : "text-pencil",
                    )}
                  >
                    {step.label}
                  </span>
                  {isCurrent && chapterProgress ? (
                    <span
                      className="text-graphite ml-auto shrink-0 text-xs"
                      data-slot="draft-path-chapter-progress"
                    >
                      <span className="font-mono font-medium tabular-nums">
                        {chapterProgress.label}
                      </span>{" "}
                      Chapters
                    </span>
                  ) : null}
                </div>

                {step.key === "expanding_chapters" && sourcesFound !== null ? (
                  <p className="text-graphite pl-6 text-xs" data-slot="draft-path-sources-found">
                    <span className="font-mono font-medium tabular-nums">{sourcesFound}</span>{" "}
                    {sourcesFound === 1 ? "source" : "sources"} found
                  </p>
                ) : null}

                {step.key === "verifying_resources" && urlProgress !== null ? (
                  <div className="text-graphite flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-6 text-xs">
                    <span data-slot="draft-path-url-progress">
                      Verified{" "}
                      <span className="font-mono font-medium tabular-nums">
                        {urlProgress.verified} / {urlProgress.total}
                      </span>{" "}
                      {urlProgress.total === 1 ? "link" : "links"}
                    </span>
                    {urlProgress.verified > 0 &&
                    urlProgress.kept != null &&
                    urlProgress.dropped != null ? (
                      <span className="text-pencil">
                        <span className="font-mono tabular-nums">{urlProgress.kept}</span> kept,{" "}
                        <span className="font-mono tabular-nums">{urlProgress.dropped}</span>{" "}
                        dropped
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {step.key === "repairing_chapters" &&
                (repairingChapterCount !== null || repairReason !== null) ? (
                  <div className="space-y-0.5 pl-6 text-xs">
                    {repairingChapterCount !== null ? (
                      <p className="text-graphite" data-slot="draft-path-repair-summary">
                        Repairing{" "}
                        <span className="font-mono font-medium tabular-nums">
                          {repairingChapterCount}
                        </span>{" "}
                        {repairingChapterCount === 1 ? "Chapter" : "Chapters"}
                      </p>
                    ) : null}
                    {repairReason !== null ? (
                      <p className="text-graphite text-pretty" data-slot="draft-path-repair-reason">
                        {CHAPTER_REPAIR_EXPLANATIONS[repairReason]}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>

        {hasBlueprintOutline ? (
          <div className="border-rule mt-5 border-t pt-4" data-slot="draft-path-blueprint-outline">
            <div className="flex items-baseline justify-between gap-3">
              <h3
                className="text-ink min-w-0 truncate text-sm font-semibold tracking-[-0.01em]"
                data-slot="draft-path-blueprint-title"
              >
                {draftTitle ?? "Planned Chapters"}
              </h3>
              {blueprintChapters.length > 0 ? (
                <span className="text-pencil shrink-0 text-xs">
                  <span className="font-mono font-medium tabular-nums">
                    {blueprintChapters.length}
                  </span>{" "}
                  {blueprintChapters.length === 1 ? "Chapter" : "Chapters"}
                </span>
              ) : null}
            </div>

            {blueprintChapters.length > 0 ? (
              <ul className="border-rule mt-3 divide-y divide-[var(--rule)] border-t">
                {blueprintChapters.map((chapter, idx) => {
                  const displayStepCount = chapter.stepCount ?? chapter.targetStepCount;
                  const isActive = chapter.status === "expanding" || chapter.status === "repairing";

                  return (
                    <li
                      className="flex items-center justify-between gap-3 py-2 text-xs transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                      data-chapter-key={chapter.key}
                      data-chapter-status={chapter.status}
                      data-slot="draft-path-blueprint-chapter"
                      key={chapter.key}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <BlueprintChapterStatusIcon index={idx} status={chapter.status} />
                        <span
                          className={cn(
                            "truncate",
                            isActive || chapter.status === "ready"
                              ? "text-ink font-medium"
                              : chapter.status === "reused" || chapter.status === "expanded"
                                ? "text-graphite"
                                : "text-pencil",
                          )}
                        >
                          {chapter.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={cn(
                            isActive
                              ? "text-accent font-medium"
                              : chapter.status === "ready"
                                ? "text-ink"
                                : "text-graphite",
                          )}
                          data-slot="draft-path-chapter-status"
                        >
                          {CHAPTER_STATUS_LABELS[chapter.status]}
                        </span>
                        <span className="text-pencil text-xs" data-slot="draft-path-chapter-steps">
                          <span className="font-mono font-medium tabular-nums">
                            {chapter.stepCount !== null
                              ? chapter.stepCount
                              : `~${chapter.targetStepCount}`}
                          </span>{" "}
                          {displayStepCount === 1 ? "Step" : "Steps"}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="border-rule mt-5 flex items-center justify-between gap-3 border-t pt-3.5 text-xs">
          <span className="text-pencil text-pretty">
            This usually takes a few minutes — you can leave this page and check the sidebar
            anytime.
          </span>
          <span
            aria-hidden="true"
            className="text-pencil shrink-0 font-mono font-medium tabular-nums"
            data-slot="draft-path-elapsed"
          >
            {formatElapsedSeconds(elapsedSeconds)}
          </span>
        </div>
      </DraftingFrame>
    </section>
  );

  if (brief === undefined) {
    return progressSection;
  }

  return (
    <div className="wide:flex-row wide:items-start wide:gap-12 flex min-h-0 flex-1 flex-col gap-6">
      <div className="flex min-w-0 max-w-[var(--column)] flex-1 flex-col">{progressSection}</div>
      <aside
        aria-label="Intake Brief recap"
        className="border-rule wide:w-[var(--ledger)] wide:shrink-0 wide:border-t-0 wide:pt-6 w-full border-t pt-5"
        data-slot="draft-path-brief-recap"
      >
        <IntakeBriefPanel brief={brief} emptyLabel="Tailoring your Path from your topic prompt." />
      </aside>
    </div>
  );
}

export interface DraftPathRefiningBannerProps {
  startedAt?: string | null;
  attempts?: number;
  generationStage?: DraftGenerationStage | null;
  chaptersCompleted?: number | null;
  chaptersTotal?: number | null;
  generationProgress?: IntakeGenerationProgressData | null;
  compact?: boolean;
  className?: string;
}

export function DraftPathRefiningBanner({
  startedAt,
  attempts = 1,
  generationStage,
  chaptersCompleted,
  chaptersTotal,
  generationProgress,
  compact = false,
  className,
}: DraftPathRefiningBannerProps) {
  const { elapsedSeconds } = useDraftElapsedSeconds(startedAt);
  const stageLabel = generationStage ? GENERATION_STAGE_LABELS[generationStage] : null;
  const chapterProgress = formatChapterProgress(chaptersCompleted, chaptersTotal);
  const urlProgress =
    generationProgress && generationProgress.totalUrls != null
      ? {
          verified: generationProgress.verifiedUrls ?? 0,
          total: generationProgress.totalUrls,
        }
      : null;
  const repairingChapterCount =
    generationProgress?.repairingChapterCount != null &&
    generationProgress.repairingChapterCount > 0
      ? generationProgress.repairingChapterCount
      : null;

  return (
    <div
      aria-live="polite"
      className={cn(
        "border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-sm",
        compact && "px-3 py-2 text-xs",
        className,
      )}
      data-slot="draft-path-refining-banner"
      role="status"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <IntakeSpinner className="text-accent shrink-0" size="sm" />
        <div className="min-w-0">
          <p className="text-ink font-medium" data-slot="draft-path-refining-stage">
            {stageLabel ? `Updating Draft Path: ${stageLabel}` : "Updating Draft Path…"}
          </p>
          {!compact ? (
            <p className="text-graphite text-xs text-pretty">
              Your existing Draft Path stays inspectable below until the update is ready.
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs tabular-nums">
        {chapterProgress ? (
          <span className="text-graphite" data-slot="draft-path-chapter-progress">
            <span className="font-mono font-medium tabular-nums">{chapterProgress.label}</span>{" "}
            Chapters
          </span>
        ) : null}
        {urlProgress !== null ? (
          <span className="text-graphite" data-slot="draft-path-url-progress">
            <span className="font-mono font-medium tabular-nums">
              {urlProgress.verified} / {urlProgress.total}
            </span>{" "}
            {urlProgress.total === 1 ? "link" : "links"}
          </span>
        ) : null}
        {repairingChapterCount !== null ? (
          <span className="text-graphite" data-slot="draft-path-repair-summary">
            Repairing{" "}
            <span className="font-mono font-medium tabular-nums">{repairingChapterCount}</span>{" "}
            {repairingChapterCount === 1 ? "Chapter" : "Chapters"}
          </span>
        ) : null}
        {attempts > 1 ? (
          <span className="text-graphite font-mono font-medium" data-slot="draft-path-attempt">
            Attempt {attempts} of 3
          </span>
        ) : null}
        <span
          aria-hidden="true"
          className="text-pencil font-mono font-medium"
          data-slot="draft-path-elapsed"
        >
          {formatElapsedSeconds(elapsedSeconds)}
        </span>
      </div>
    </div>
  );
}

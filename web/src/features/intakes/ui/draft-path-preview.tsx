import * as React from "react";
import type { DraftPathData, UrlVerificationSummaryData } from "@/features/intakes/api/intakes";
import type { DraftPathDiff } from "@/features/intakes/model/draft-path-diff";
import { DraftSkillTreePreview } from "@/features/intakes/ui/draft-skill-tree-preview";
import { IntakeSpinner } from "@/features/intakes/ui/intake-loaders";
import { computeBranchStructureSummary } from "@/shared/lib/skill-tree-layout";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { DisclosurePanel } from "@/shared/ui/disclosure";

type DraftChapterData = DraftPathData["chapters"][number];

export interface DraftPathPreviewProps {
  draftPath: DraftPathData | null;
  isGenerating: boolean;
  verificationSummary?: UrlVerificationSummaryData | null;
  diff?: DraftPathDiff | null;
  onDismissDiff?: () => void;
  selectedChapterKey?: string | null;
  onSelectChapterKey?: (key: string) => void;
  onRefineChapter?: (chapter: DraftChapterData) => void;
  isBusy?: boolean;
  diffRegionRef?: React.RefObject<HTMLDivElement | null>;
}

function extractHostDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return rawUrl;
  }
}

function formatStepNumber(index: number): string {
  return String(index).padStart(2, "0");
}

function formatResourceCount(count: number): string {
  if (count === 0) {
    return "No Resources";
  }
  return count === 1 ? "1 Resource" : `${count} Resources`;
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function formatResourceKind(kind?: string): string | null {
  switch (kind) {
    case "video":
      return "Video";
    case "article":
      return "Article";
    case "lab":
      return "Lab";
    case "docs":
      return "Docs";
    default:
      return null;
  }
}

function ChevronIcon({ open, className }: { open: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        "text-pencil size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
        open && "rotate-90",
        className,
      )}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function DraftDiffBanner({ diff, onDismiss }: { diff: DraftPathDiff; onDismiss?: () => void }) {
  if (diff.kind === "replaced") {
    return (
      <div
        aria-live="polite"
        className="border-rule bg-paper-2 flex items-center justify-between gap-3 rounded-md border px-3.5 py-2 text-sm"
        role="status"
      >
        <span className="text-graphite">{diff.summaryText}</span>
        {onDismiss ? (
          <Button
            className="h-7 px-2 text-xs md:h-7 md:text-xs"
            onClick={onDismiss}
            type="button"
            variant="text"
          >
            Dismiss
          </Button>
        ) : null}
      </div>
    );
  }

  if (!diff.hasChapterChanges && !diff.pathMetadataUpdated) {
    return null;
  }

  const summaryParts = [
    diff.addedKeys.length > 0 ? `Added: ${diff.addedKeys.length}` : null,
    diff.removedTitles.length > 0 ? `Removed: ${diff.removedTitles.join(", ")}` : null,
    diff.rewiredKeys.length > 0 ? `Prerequisites updated: ${diff.rewiredKeys.length}` : null,
    diff.updatedKeys.length > 0 ? `Updated: ${diff.updatedKeys.length}` : null,
    !diff.hasChapterChanges && diff.pathMetadataUpdated ? "Path summary updated" : null,
  ].filter(Boolean);

  return (
    <section
      aria-label="Updated Draft Path"
      className="border-rule bg-paper-2 flex flex-wrap items-start justify-between gap-3 rounded-md border px-3.5 py-2.5 text-sm"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-ink font-semibold">Updated Draft Path</p>
        <p className="text-graphite text-xs text-pretty">{summaryParts.join(" · ")}</p>
      </div>
      {onDismiss ? (
        <Button
          className="h-7 shrink-0 px-2 text-xs md:h-7 md:text-xs"
          onClick={onDismiss}
          type="button"
          variant="text"
        >
          Dismiss
        </Button>
      ) : null}
    </section>
  );
}

export function DraftPathPreview({
  draftPath,
  isGenerating,
  verificationSummary,
  diff = null,
  onDismissDiff,
  selectedChapterKey = null,
  onSelectChapterKey,
  onRefineChapter,
  isBusy = false,
  diffRegionRef,
}: DraftPathPreviewProps) {
  const baseId = React.useId();
  const [openChapters, setOpenChapters] = React.useState<ReadonlySet<number>>(() => new Set([0]));
  const [openSteps, setOpenSteps] = React.useState<ReadonlySet<string>>(() => new Set());
  const [fallbackSelectedKey, setFallbackSelectedKey] = React.useState<string | null>(null);
  const prevHasDraftRef = React.useRef(Boolean(draftPath));

  React.useEffect(() => {
    const hasDraft = Boolean(draftPath);
    if (hasDraft && !prevHasDraftRef.current) {
      setOpenChapters(new Set([0]));
      setOpenSteps(new Set());
    }
    prevHasDraftRef.current = hasDraft;
  }, [draftPath]);

  const toggleChapter = (chapterIdx: number) => {
    setOpenChapters((prev) => {
      const next = new Set(prev);
      if (next.has(chapterIdx)) {
        next.delete(chapterIdx);
      } else {
        next.add(chapterIdx);
      }
      return next;
    });
  };

  const toggleStep = (stepKey: string) => {
    setOpenSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepKey)) {
        next.delete(stepKey);
      } else {
        next.add(stepKey);
      }
      return next;
    });
  };

  if (!draftPath) {
    return (
      <section aria-label="Draft Path preview" className="min-w-0">
        <div className="border-rule border-t pt-5 lg:border-t-0 lg:pt-0">
          <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Draft Path</h2>
          <p className="text-graphite mt-2 text-sm text-pretty">
            {isGenerating
              ? "Synthesizing Chapters, Study Briefs, and verifying external Resource links…"
              : "Answer a few clarifying questions—or click Generate now at any time—to preview your structured Draft Path here before starting."}
          </p>
        </div>
      </section>
    );
  }

  const totalSteps = draftPath.chapters.reduce((sum, ch) => sum + ch.steps.length, 0);
  const totalXp = draftPath.chapters.reduce(
    (sum, ch) => sum + ch.steps.reduce((stepSum, step) => stepSum + step.xp, 0),
    0,
  );
  const structure = computeBranchStructureSummary(draftPath.chapters);
  const resolvedSelectedKey = selectedChapterKey ?? fallbackSelectedKey;
  const handleSelectChapterKey = onSelectChapterKey ?? setFallbackSelectedKey;

  let runningStepNumber = 0;

  return (
    <section
      aria-label="Draft Path preview"
      className={cn("min-w-0 space-y-5", !structure.hasBranches && "max-w-[720px]")}
    >
      <header className="border-ink border-t pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-ink text-lg font-semibold tracking-[-0.02em] text-balance">
            {draftPath.title}
          </h2>
          {isGenerating ? (
            <span
              aria-live="polite"
              className="text-accent inline-flex shrink-0 items-center gap-1.5 text-xs font-medium"
              role="status"
            >
              <IntakeSpinner className="text-accent" size="sm" />
              <span>Updating Draft Path…</span>
            </span>
          ) : null}
        </div>
        <p className="text-graphite mt-1.5 text-sm text-pretty">{draftPath.description}</p>

        <dl className="border-rule mt-4 grid grid-cols-3 gap-4 border-y py-3 text-sm">
          <div>
            <dt className="text-pencil text-xs">Chapters</dt>
            <dd className="text-ink mt-0.5 font-mono font-medium tabular-nums">
              {draftPath.chapters.length}
            </dd>
          </div>
          <div>
            <dt className="text-pencil text-xs">Steps</dt>
            <dd className="text-ink mt-0.5 font-mono font-medium tabular-nums">{totalSteps}</dd>
          </div>
          <div>
            <dt className="text-pencil text-xs">Total XP</dt>
            <dd className="text-ink mt-0.5 font-mono font-medium tabular-nums">{totalXp} XP</dd>
          </div>
        </dl>

        {structure.hasBranches ? (
          <p className="text-graphite mt-2.5 text-xs">{structure.summaryLine}</p>
        ) : null}

        {verificationSummary && verificationSummary.checked > 0 ? (
          <p className="text-pencil mt-2.5 text-xs">
            Verified{" "}
            <span className="font-mono font-medium tabular-nums">{verificationSummary.kept}</span>{" "}
            of{" "}
            <span className="font-mono font-medium tabular-nums">
              {verificationSummary.checked}
            </span>{" "}
            external Resource links
            {verificationSummary.dropped > 0
              ? ` (${verificationSummary.dropped} unreachable dropped)`
              : ""}
            .
          </p>
        ) : null}
      </header>

      <div ref={diffRegionRef}>
        {diff ? <DraftDiffBanner diff={diff} onDismiss={onDismissDiff} /> : null}
      </div>

      {structure.hasBranches ? (
        <DraftSkillTreePreview
          diff={diff}
          draftPath={draftPath}
          isBusy={isBusy}
          onRefineChapter={onRefineChapter}
          onSelectChapterKey={handleSelectChapterKey}
          selectedChapterKey={resolvedSelectedKey}
        />
      ) : (
        <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
          {draftPath.chapters.map((chapter, chapterIdx) => {
            const chapterXp = chapter.steps.reduce((sum, step) => sum + step.xp, 0);
            const chapterNumber = chapterIdx + 1;
            const isChapterOpen = openChapters.has(chapterIdx);
            const chapterPanelId = `${baseId}-chapter-${chapterIdx}`;
            const chapterKey = chapter.key ?? `chapter-${chapterIdx}`;
            const marker = diff?.markersByKey[chapterKey];
            const changeNote = diff?.notesByKey[chapterKey];

            return (
              <div className="py-1" key={`${chapterKey}-${chapter.title}-${chapterXp}`}>
                <h3 className="m-0">
                  <button
                    aria-controls={chapterPanelId}
                    aria-expanded={isChapterOpen}
                    className="hover:bg-paper-2 flex min-h-[var(--hit)] w-full cursor-pointer items-center justify-between gap-3 rounded-md px-1.5 py-2 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                    onClick={() => {
                      toggleChapter(chapterIdx);
                    }}
                    type="button"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ChevronIcon open={isChapterOpen} />
                      <span className="text-pencil shrink-0 font-mono text-sm font-medium tabular-nums">
                        {chapterNumber}
                      </span>
                      <span className="text-ink truncate text-base font-semibold tracking-[-0.01em]">
                        {chapter.title}
                      </span>
                      {marker ? (
                        <span className="border-accent bg-accent-wash text-accent shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] leading-tight font-medium">
                          {marker}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                      {chapter.steps.length} {chapter.steps.length === 1 ? "Step" : "Steps"},{" "}
                      {chapterXp} XP
                    </span>
                  </button>
                </h3>

                <DisclosurePanel id={chapterPanelId} open={isChapterOpen}>
                  <div className="pb-3 pl-1.5">
                    {chapter.description ? (
                      <p className="text-graphite mt-1 pl-5 text-sm text-pretty">
                        {chapter.description}
                      </p>
                    ) : null}
                    {changeNote ? (
                      <p className="text-accent mt-1 pl-5 text-xs font-medium text-pretty">
                        {changeNote}
                      </p>
                    ) : null}

                    <ol className="border-rule mt-3 divide-y divide-[var(--rule)] border-t">
                      {chapter.steps.map((step, stepIdx) => {
                        runningStepNumber += 1;
                        const stepNum = formatStepNumber(runningStepNumber);
                        const stepKey = `${chapterIdx}:${stepIdx}`;
                        const isStepOpen = openSteps.has(stepKey);
                        const stepPanelId = `${baseId}-step-${chapterIdx}-${stepIdx}`;
                        const resourceCount = step.resources?.length ?? 0;

                        return (
                          <li
                            key={`${chapter.title}-${step.title}-${step.completionMode}-${step.xp}`}
                          >
                            <button
                              aria-controls={stepPanelId}
                              aria-expanded={isStepOpen}
                              className="hover:bg-paper-2 grid min-h-[var(--hit)] w-full cursor-pointer grid-cols-[18px_28px_1fr_auto] items-baseline gap-2 rounded-md px-1 py-2.5 text-left transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                              onClick={() => {
                                toggleStep(stepKey);
                              }}
                              type="button"
                            >
                              <span className="flex items-center self-center">
                                <ChevronIcon className="size-3" open={isStepOpen} />
                              </span>
                              <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                                {stepNum}
                              </span>
                              <span className="min-w-0">
                                <span className="text-ink block text-base font-medium">
                                  {step.title}
                                </span>
                                <span className="text-pencil mt-0.5 block text-xs">
                                  {step.completionMode === "quiz"
                                    ? "Quiz-gated Step"
                                    : "Manual deliverable"}
                                  {", "}
                                  {formatResourceCount(resourceCount)}
                                </span>
                              </span>
                              <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                                {step.xp} XP
                              </span>
                            </button>

                            <DisclosurePanel id={stepPanelId} open={isStepOpen}>
                              <div className="pt-1 pb-3 pl-[54px]">
                                <p className="text-graphite text-sm text-pretty">
                                  {step.studyBriefMarkdown}
                                </p>

                                {step.resources && step.resources.length > 0 ? (
                                  <ul className="mt-2.5 space-y-1">
                                    {step.resources.map((resource) => {
                                      const safeHref = isSafeExternalUrl(resource.url)
                                        ? resource.url.trim()
                                        : null;
                                      const kindLabel = formatResourceKind(resource.kind);
                                      return (
                                        <li key={resource.url}>
                                          {safeHref ? (
                                            <a
                                              className="group border-rule hover:bg-paper-2 relative flex min-h-[var(--hit)] items-center justify-between gap-2 border-t px-1 py-1.5 no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                                              href={safeHref}
                                              rel="noopener noreferrer"
                                              target="_blank"
                                            >
                                              <span className="min-w-0">
                                                <span className="text-ink block truncate text-sm font-medium">
                                                  {resource.title}
                                                </span>
                                                <span className="text-pencil flex min-w-0 items-baseline gap-2 text-xs">
                                                  {kindLabel ? (
                                                    <span className="shrink-0">{kindLabel}</span>
                                                  ) : null}
                                                  <span className="truncate">
                                                    {extractHostDomain(safeHref)}
                                                  </span>
                                                </span>
                                              </span>
                                              <span className="sr-only"> (opens in a new tab)</span>
                                              <svg
                                                aria-hidden="true"
                                                className="text-pencil size-3.5 shrink-0 transition-transform duration-[var(--t-press)] ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth={1.6}
                                                viewBox="0 0 24 24"
                                              >
                                                <path d="M7 17 17 7M9 7h8v8" />
                                              </svg>
                                            </a>
                                          ) : (
                                            <div className="border-rule flex min-h-[var(--hit)] items-center border-t py-1.5">
                                              <span className="min-w-0">
                                                <span className="text-ink block truncate text-sm font-medium">
                                                  {resource.title}
                                                </span>
                                              </span>
                                            </div>
                                          )}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : (
                                  <p className="text-pencil mt-2 text-xs">
                                    No verified Resources for this Step yet.
                                  </p>
                                )}
                              </div>
                            </DisclosurePanel>
                          </li>
                        );
                      })}
                    </ol>

                    {onRefineChapter ? (
                      <div className="mt-3 pl-5">
                        <Button
                          disabled={isBusy}
                          onClick={() => {
                            onRefineChapter(chapter);
                          }}
                          type="button"
                          variant="line"
                        >
                          Refine this Chapter
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </DisclosurePanel>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

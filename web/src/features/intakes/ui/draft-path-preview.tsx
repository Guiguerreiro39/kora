import type { DraftPathData, UrlVerificationSummaryData } from "@/features/intakes/api/intakes";
import { isSafeExternalUrl } from "@/shared/lib/url";

export interface DraftPathPreviewProps {
  draftPath: DraftPathData | null;
  isGenerating: boolean;
  verificationSummary?: UrlVerificationSummaryData | null;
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

export function DraftPathPreview({
  draftPath,
  isGenerating,
  verificationSummary,
}: DraftPathPreviewProps) {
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

  let runningStepNumber = 0;

  return (
    <section aria-label="Draft Path preview" className="min-w-0 space-y-6">
      <header className="border-ink border-t pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-ink text-lg font-semibold tracking-[-0.02em] text-balance">
            {draftPath.title}
          </h2>
          {isGenerating ? (
            <span aria-live="polite" className="text-accent shrink-0 text-xs font-medium">
              Updating Draft Path…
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

      <div className="space-y-6">
        {draftPath.chapters.map((chapter, chapterIdx) => {
          const chapterXp = chapter.steps.reduce((sum, step) => sum + step.xp, 0);
          const chapterNumber = chapterIdx + 1;

          return (
            <div
              className="border-rule border-t pt-4"
              key={`${chapter.title}-${chapter.description}-${chapterXp}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-ink text-base font-semibold tracking-[-0.01em] text-balance">
                  <span className="text-pencil mr-2 font-mono text-sm font-medium tabular-nums">
                    {chapterNumber}
                  </span>
                  {chapter.title}
                </h3>
                <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                  {chapter.steps.length} {chapter.steps.length === 1 ? "Step" : "Steps"},{" "}
                  {chapterXp} XP
                </span>
              </div>

              {chapter.description ? (
                <p className="text-graphite mt-1 text-sm text-pretty">{chapter.description}</p>
              ) : null}

              <ol className="border-rule mt-3 divide-y divide-[var(--rule)] border-t">
                {chapter.steps.map((step) => {
                  runningStepNumber += 1;
                  const stepNum = formatStepNumber(runningStepNumber);

                  return (
                    <li
                      className="py-3"
                      key={`${chapter.title}-${step.title}-${step.completionMode}-${step.xp}`}
                    >
                      <div className="grid grid-cols-[28px_1fr_auto] items-baseline gap-2">
                        <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                          {stepNum}
                        </span>
                        <div className="min-w-0">
                          <div className="text-ink text-base font-medium">{step.title}</div>
                          <div className="text-pencil mt-0.5 text-xs">
                            {step.completionMode === "quiz"
                              ? "Quiz-gated Step"
                              : "Manual deliverable"}
                          </div>
                        </div>
                        <span className="text-pencil shrink-0 font-mono text-xs font-medium tabular-nums">
                          {step.xp} XP
                        </span>
                      </div>

                      <p className="text-graphite mt-2 pl-[36px] text-sm text-pretty">
                        {step.studyBriefMarkdown}
                      </p>

                      {step.resources && step.resources.length > 0 ? (
                        <ul className="mt-2.5 space-y-1 pl-[36px]">
                          {step.resources.map((resource) => {
                            const safeHref = isSafeExternalUrl(resource.url)
                              ? resource.url.trim()
                              : null;
                            return (
                              <li key={resource.url}>
                                {safeHref ? (
                                  <a
                                    className="border-rule hover:bg-paper-2 flex min-h-[40px] items-center justify-between gap-2 border-t py-1.5 no-underline transition-colors"
                                    href={safeHref}
                                    rel="noopener noreferrer"
                                    target="_blank"
                                  >
                                    <span className="min-w-0">
                                      <span className="text-ink block truncate text-sm font-medium">
                                        {resource.title}
                                      </span>
                                      <span className="text-pencil block truncate text-xs">
                                        {extractHostDomain(safeHref)}
                                      </span>
                                    </span>
                                    <span className="sr-only">(opens in a new tab)</span>
                                    <svg
                                      aria-hidden="true"
                                      className="text-pencil size-3.5 shrink-0"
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
                                  <div className="border-rule flex min-h-[40px] items-center border-t py-1.5">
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
                        <p className="text-pencil mt-2 pl-[36px] text-xs">
                          No verified Resources for this Step yet.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </section>
  );
}

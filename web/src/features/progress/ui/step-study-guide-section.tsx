import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { applyStudyGuideToStepCache, streamStudyGuide } from "@/features/progress/api/study-guide";
import { splitStudyGuideForRendering } from "@/features/progress/model/study-guide";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE, formatShortDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { ThinkingDots } from "@/shared/ui/loader";
import { MarkdownContent } from "@/shared/ui/markdown-content";

export interface StepStudyGuideSectionProps {
  pathId: string;
  step: StepView;
  studyGuideMarkdown: string | null;
  studyGuideGeneratedAt: string | null;
  timeZone?: string;
  isCompleted: boolean;
  isLocked: boolean;
  isSavingCompletion?: boolean;
  onAskTutor: (prompt: string) => void;
  onPrimaryAction: () => void;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim();
}

export function StepStudyGuideSection(props: StepStudyGuideSectionProps) {
  return <StepStudyGuideSectionInner key={props.step.id} {...props} />;
}

function StepStudyGuideSectionInner({
  pathId,
  step,
  studyGuideMarkdown,
  studyGuideGeneratedAt,
  timeZone = DEFAULT_TIME_ZONE,
  isCompleted,
  isLocked,
  isSavingCompletion = false,
  onAskTutor,
  onPrimaryAction,
}: StepStudyGuideSectionProps) {
  const headingId = React.useId();
  const queryClient = useQueryClient();
  const abortRef = React.useRef<AbortController | null>(null);

  const [isStreaming, setIsStreaming] = React.useState(false);
  const [streamedDraft, setStreamedDraft] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const handleGenerate = async () => {
    if (isLocked || isStreaming) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsStreaming(true);
    setStreamedDraft("");
    setErrorMessage(null);

    let accumulated = "";
    let sawError = false;

    try {
      await streamStudyGuide(pathId, step.id, {
        signal: controller.signal,
        onChunk: (delta) => {
          accumulated += delta;
          setStreamedDraft(accumulated);
        },
        onDone: (payload) => {
          applyStudyGuideToStepCache(queryClient, pathId, step.id, payload);
          setStreamedDraft("");
          setIsStreaming(false);
        },
        onStreamError: (err) => {
          sawError = true;
          setStreamedDraft("");
          setErrorMessage(err.message);
          setIsStreaming(false);
        },
      });
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      sawError = true;
      const message =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Could not generate Study Guide. Please try again.";
      setStreamedDraft("");
      setErrorMessage(message);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!controller.signal.aborted && !sawError) {
        setIsStreaming(false);
      }
    }
  };

  const hasCachedGuide = Boolean(studyGuideMarkdown && studyGuideMarkdown.trim().length > 0);
  const activeMarkdown =
    isStreaming && streamedDraft.trim().length > 0 ? streamedDraft : studyGuideMarkdown;
  const hasVisibleGuide = Boolean(activeMarkdown && activeMarkdown.trim().length > 0);
  const parsed = activeMarkdown ? splitStudyGuideForRendering(activeMarkdown) : null;
  const keyedSelfCheckItems = React.useMemo(() => {
    if (!parsed) {
      return [];
    }
    const seen = new Map<string, number>();
    return parsed.selfCheckItems.map((prompt) => {
      const count = (seen.get(prompt) ?? 0) + 1;
      seen.set(prompt, count);
      return {
        key: `${prompt}-${count}`,
        prompt,
        plainPrompt: stripInlineMarkdown(prompt),
      };
    });
  }, [parsed]);

  return (
    <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
            Study Guide
          </h2>
          {studyGuideGeneratedAt && !isStreaming ? (
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              Generated {formatShortDate(studyGuideGeneratedAt, timeZone)}
            </span>
          ) : null}
        </div>

        <Button
          busy={isStreaming}
          disabled={isLocked || isStreaming}
          onClick={() => {
            void handleGenerate();
          }}
          type="button"
          variant={hasCachedGuide ? "line" : "go"}
        >
          {hasCachedGuide ? "Regenerate" : "Generate Study Guide"}
        </Button>
      </div>

      {isStreaming ? (
        <div className="mt-3">
          <ThinkingDots
            label={hasCachedGuide ? "Regenerating Study Guide…" : "Writing Study Guide…"}
            size="sm"
            tone="graphite"
          />
        </div>
      ) : null}

      {errorMessage ? (
        <p className="bg-alarm-wash text-alarm mt-3 rounded-md px-3 py-2 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      {!hasVisibleGuide && !isStreaming ? (
        <p className="text-graphite mt-3 text-sm text-pretty">
          {isLocked
            ? "Unlock this Step by completing earlier Steps in sequence to generate its Study Guide."
            : "Generate a tailored walkthrough, mental models, worked examples, and reflection checks before continuing."}
        </p>
      ) : null}

      {parsed ? (
        <div className="mt-4 space-y-5">
          {parsed.bodyBeforeSelfCheck ? (
            <MarkdownContent content={parsed.bodyBeforeSelfCheck} />
          ) : null}

          {parsed.selfCheckHeading && keyedSelfCheckItems.length > 0 ? (
            <div className="border-rule border-t pt-4">
              <h3 className="text-ink text-sm font-semibold tracking-[-0.01em]">
                {parsed.selfCheckHeading}
              </h3>
              <ol className="text-ink mt-3 list-decimal space-y-3 pl-5 text-sm leading-6">
                {keyedSelfCheckItems.map((item) => (
                  <li key={item.key}>
                    <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                      <MarkdownContent
                        className="min-w-0 flex-1 text-pretty [&_p]:m-0"
                        content={item.prompt}
                      />
                      <Button
                        aria-label={`Ask Tutor: ${item.plainPrompt}`}
                        className="shrink-0 px-1.5"
                        disabled={isLocked}
                        onClick={() => {
                          onAskTutor(item.plainPrompt);
                        }}
                        type="button"
                        variant="text"
                      >
                        Ask Tutor
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {parsed.trailingMarkdown ? <MarkdownContent content={parsed.trailingMarkdown} /> : null}

          {!isStreaming && !isLocked && !isCompleted ? (
            <div
              className="border-rule bg-paper-2 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3"
              data-slot="study-guide-handoff"
            >
              <p className="text-ink text-sm font-medium text-pretty">
                {step.completionMode === "quiz"
                  ? "Ready to test yourself?"
                  : "Finished the deliverable?"}
              </p>
              <Button
                busy={step.completionMode === "manual" ? isSavingCompletion : false}
                disabled={step.completionMode === "manual" ? isSavingCompletion : false}
                onClick={onPrimaryAction}
                type="button"
                variant="go"
              >
                {step.completionMode === "quiz" ? "Take the Quiz" : "Mark Step complete"}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { applyStudyGuideToStepCache, streamStudyGuide } from "@/features/progress/api/study-guide";
import {
  createInitialModalSsePanelState,
  type ModalSsePanelEvent,
  type ModalSsePanelState,
  transitionModalSsePanel,
} from "@/features/progress/model/modal-sse-panel.machine";
import { splitStudyGuideForRendering } from "@/features/progress/model/study-guide";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE, formatShortDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogReadingBody,
  DialogReadingFooter,
  DialogReadingHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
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
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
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
  triggerRef: externalTriggerRef,
  onAskTutor,
  onPrimaryAction,
}: StepStudyGuideSectionProps) {
  const headingId = React.useId();
  const queryClient = useQueryClient();
  const abortRef = React.useRef<AbortController | null>(null);
  const internalTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const triggerRef = externalTriggerRef ?? internalTriggerRef;
  const suppressCloseAutoFocusRef = React.useRef(false);
  const mountedRef = React.useRef(true);

  const panelMachineRef = React.useRef<ModalSsePanelState>({
    ...createInitialModalSsePanelState(),
    cached: Boolean(studyGuideMarkdown && studyGuideMarkdown.trim().length > 0),
  });
  const [open, setOpen] = React.useState(false);
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [streamedDraft, setStreamedDraft] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const dispatchPanel = React.useCallback((event: ModalSsePanelEvent) => {
    const result = transitionModalSsePanel(panelMachineRef.current, event, {
      useLazyGetOnOpen: false,
    });
    panelMachineRef.current = result.state;
    return result;
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    panelMachineRef.current = { ...panelMachineRef.current, mounted: true };
    return () => {
      mountedRef.current = false;
      dispatchPanel({ type: "unmountPanel" });
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [dispatchPanel]);

  const handleGenerate = async () => {
    if (isLocked || isStreaming) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatchPanel({ type: "openDialog" });
    dispatchPanel({ type: "startSseGenerate" });
    setIsStreaming(true);
    setStreamedDraft("");
    setErrorMessage(null);

    let accumulated = "";
    let sawError = false;

    try {
      await streamStudyGuide(pathId, step.id, {
        signal: controller.signal,
        onChunk: (delta) => {
          if (!mountedRef.current || controller.signal.aborted) {
            return;
          }
          accumulated += delta;
          setStreamedDraft(accumulated);
        },
        onDone: (payload) => {
          applyStudyGuideToStepCache(queryClient, pathId, step.id, payload);
          if (!mountedRef.current || controller.signal.aborted) {
            return;
          }
          dispatchPanel({ type: "sseComplete" });
          setStreamedDraft("");
          setIsStreaming(false);
        },
        onStreamError: (err) => {
          sawError = true;
          if (!mountedRef.current || controller.signal.aborted) {
            return;
          }
          dispatchPanel({ type: "sseFail" });
          setStreamedDraft("");
          setErrorMessage(err.message);
          setIsStreaming(false);
        },
      });
    } catch (err) {
      if (controller.signal.aborted || !mountedRef.current) {
        return;
      }
      sawError = true;
      dispatchPanel({ type: "sseFail" });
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
      if (mountedRef.current && !controller.signal.aborted && !sawError) {
        dispatchPanel({ type: "sseComplete" });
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

  const showOpenAction = hasCachedGuide || isStreaming;

  return (
    <section aria-labelledby={headingId} className="border-rule mt-8 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
            Study Guide
          </h2>
          {isStreaming ? (
            <ThinkingDots
              label={hasCachedGuide ? "Regenerating…" : "Writing…"}
              size="sm"
              tone="graphite"
            />
          ) : studyGuideGeneratedAt ? (
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              Generated {formatShortDate(studyGuideGeneratedAt, timeZone)}
            </span>
          ) : isLocked ? (
            <span className="text-pencil text-xs">Locked — unlock earlier Steps first</span>
          ) : null}
        </div>

        <Button
          disabled={isLocked && !hasCachedGuide}
          onClick={() => {
            dispatchPanel({ type: "openDialog" });
            setOpen(true);
            if (!showOpenAction) {
              void handleGenerate();
            }
          }}
          ref={triggerRef}
          type="button"
          variant={showOpenAction ? "line" : "go"}
        >
          {showOpenAction ? "Open Study Guide" : "Generate Study Guide"}
        </Button>
      </div>

      {!open && errorMessage ? (
        <p className="bg-alarm-wash text-alarm mt-3 rounded-md px-3 py-2 text-sm" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <Dialog
        onOpenChange={(nextOpen) => {
          dispatchPanel({ type: nextOpen ? "openDialog" : "closeDialog" });
          setOpen(nextOpen);
        }}
        open={open}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            if (suppressCloseAutoFocusRef.current) {
              suppressCloseAutoFocusRef.current = false;
              event.preventDefault();
              return;
            }
            if (triggerRef.current) {
              event.preventDefault();
              triggerRef.current.focus();
            }
          }}
          showCloseButton={false}
          variant="reading"
        >
          <DialogReadingHeader>
            <div className="min-w-0 flex-1">
              <DialogTitle>Study Guide</DialogTitle>
              <DialogDescription className="mt-0.5 truncate">{step.title}</DialogDescription>
              {isStreaming ? (
                <div className="mt-1.5">
                  <ThinkingDots
                    label={hasCachedGuide ? "Regenerating Study Guide…" : "Writing Study Guide…"}
                    size="sm"
                    tone="graphite"
                  />
                </div>
              ) : studyGuideGeneratedAt ? (
                <p className="text-pencil mt-1 font-mono text-xs font-medium tracking-normal tabular-nums">
                  Generated {formatShortDate(studyGuideGeneratedAt, timeZone)}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasCachedGuide && !isLocked ? (
                <Button
                  busy={isStreaming}
                  disabled={isStreaming}
                  onClick={() => {
                    void handleGenerate();
                  }}
                  type="button"
                  variant="line"
                >
                  Regenerate
                </Button>
              ) : null}
              <DialogCloseButton closeLabel="Close Study Guide" />
            </div>
          </DialogReadingHeader>

          <DialogReadingBody>
            {errorMessage ? (
              <p
                className="bg-alarm-wash text-alarm mb-4 rounded-md px-3 py-2 text-sm"
                role="alert"
              >
                {errorMessage}
              </p>
            ) : null}

            {!hasVisibleGuide && !isStreaming ? (
              <div className="space-y-3">
                <p className="text-graphite text-sm text-pretty">
                  {isLocked
                    ? "Unlock this Step by completing earlier Steps in sequence to generate its Study Guide."
                    : "Generate a tailored walkthrough, mental models, worked examples, and reflection checks before continuing."}
                </p>
                {!isLocked && errorMessage ? (
                  <Button
                    onClick={() => {
                      void handleGenerate();
                    }}
                    type="button"
                    variant="go"
                  >
                    Try again
                  </Button>
                ) : null}
              </div>
            ) : null}

            {isStreaming && !hasVisibleGuide ? (
              <p className="text-graphite text-sm text-pretty">
                Drafting walkthrough, worked examples, and reflection checks…
              </p>
            ) : null}

            {parsed ? (
              <div className="space-y-5">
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
                                suppressCloseAutoFocusRef.current = true;
                                setOpen(false);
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

                {parsed.trailingMarkdown ? (
                  <MarkdownContent content={parsed.trailingMarkdown} />
                ) : null}
              </div>
            ) : null}
          </DialogReadingBody>

          {hasVisibleGuide && !isStreaming && !isLocked && !isCompleted ? (
            <DialogReadingFooter
              className="flex flex-wrap items-center justify-between gap-3"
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
                onClick={() => {
                  if (step.completionMode === "quiz") {
                    suppressCloseAutoFocusRef.current = true;
                    setOpen(false);
                  }
                  onPrimaryAction();
                }}
                type="button"
                variant="go"
              >
                {step.completionMode === "quiz" ? "Take the Quiz" : "Mark Step complete"}
              </Button>
            </DialogReadingFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

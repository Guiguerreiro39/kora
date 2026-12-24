import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  type ChapterSummaryData,
  type StreamChapterSummaryError,
  streamChapterSummary,
  useChapterSummary,
} from "@/features/progress/api/chapter-summary";
import {
  createInitialModalSsePanelState,
  type ModalSsePanelEvent,
  type ModalSsePanelState,
  transitionModalSsePanel,
} from "@/features/progress/model/modal-sse-panel.machine";
import { isChapterReached } from "@/features/progress/model/selectors";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1ChaptersChapterIdSummaryQueryKey,
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdQueryKey,
} from "@/shared/api/generated/endpoints";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import { DEFAULT_TIME_ZONE, formatBadgeDate } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogReadingBody,
  DialogReadingHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Spinner, ThinkingDots } from "@/shared/ui/loader";
import { MarkdownContent } from "@/shared/ui/markdown-content";
import { SkeletonBar, SkeletonRegion } from "@/shared/ui/skeleton";

export interface ChapterSummaryPanelProps {
  pathId: string;
  chapter: ChapterView;
  timeZone?: string;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function extractStreamErrorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") {
    return (err as StreamChapterSummaryError).message;
  }
  return "Couldn’t generate Chapter Summary. Please try again.";
}

function StreamingIndicator({ isRegenerating = false }: { isRegenerating?: boolean }) {
  return (
    <div
      aria-live="polite"
      className="text-graphite flex items-center gap-2 text-xs"
      data-slot="summary-streaming-indicator"
      role="status"
    >
      <Spinner size="sm" tone="accent" />
      <span>
        {isRegenerating ? "Regenerating Chapter Summary…" : "Generating Chapter Summary…"}
      </span>
      <ThinkingDots aria-hidden="true" size="sm" tone="accent" />
    </div>
  );
}

export function ChapterSummaryPanel(props: ChapterSummaryPanelProps) {
  return <ChapterSummaryPanelInner key={props.chapter.id} {...props} />;
}

function ChapterSummaryPanelInner({
  pathId,
  chapter,
  timeZone = DEFAULT_TIME_ZONE,
}: ChapterSummaryPanelProps) {
  const queryClient = useQueryClient();
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const mountedRef = React.useRef(true);

  const panelMachineRef = React.useRef<ModalSsePanelState>({
    ...createInitialModalSsePanelState(),
    cached: Boolean(chapter.summaryGeneratedAt),
  });
  const [open, setOpen] = React.useState(false);
  const [queryEnabled, setQueryEnabled] = React.useState(false);
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [streamedMarkdown, setStreamedMarkdown] = React.useState("");
  const [streamError, setStreamError] = React.useState<string | null>(null);

  const dispatchPanel = React.useCallback((event: ModalSsePanelEvent) => {
    const result = transitionModalSsePanel(panelMachineRef.current, event, {
      useLazyGetOnOpen: true,
    });
    panelMachineRef.current = result.state;
    return result;
  }, []);

  const reached = isChapterReached(chapter);
  const summaryQuery = useChapterSummary(chapter.id, { enabled: reached && queryEnabled });

  React.useEffect(() => {
    if (queryEnabled && !summaryQuery.isFetching && panelMachineRef.current.lazyGetActive) {
      dispatchPanel({ type: "lazyGetDone" });
    }
  }, [dispatchPanel, queryEnabled, summaryQuery.isFetching]);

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

  const cachedData: ChapterSummaryData | undefined = summaryQuery.data;
  const effectiveGeneratedAt = cachedData?.summaryGeneratedAt ?? chapter.summaryGeneratedAt;
  const hasCachedSummary = Boolean(
    cachedData?.summaryMarkdown ?? (!summaryQuery.data && chapter.summaryGeneratedAt),
  );
  const isChapterComplete = chapter.total > 0 && chapter.done === chapter.total;
  const showOpenAction = hasCachedSummary || isStreaming;

  const startGeneration = React.useCallback(
    async (regenerate: boolean) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      dispatchPanel({ type: "openDialog" });
      dispatchPanel({ type: "startSseGenerate" });
      setOpen(true);
      setIsStreaming(true);
      setStreamedMarkdown("");
      setStreamError(null);

      await queryClient.cancelQueries({
        queryKey: getGetApiV1ChaptersChapterIdSummaryQueryKey(chapter.id),
      });

      try {
        await streamChapterSummary(chapter.id, {
          regenerate,
          signal: controller.signal,
          onChunk: (delta) => {
            if (!mountedRef.current || abortRef.current !== controller) return;
            setStreamedMarkdown((prev) => prev + delta);
          },
          onDone: ({ summary }) => {
            if (abortRef.current !== controller || controller.signal.aborted) return;
            dispatchPanel({ type: "sseComplete" });
            queryClient.setQueryData(
              getGetApiV1ChaptersChapterIdSummaryQueryKey(chapter.id),
              summary,
            );
            void queryClient.invalidateQueries({
              queryKey: getGetApiV1PathsPathIdQueryKey(pathId),
            });
            void queryClient.invalidateQueries({
              queryKey: getGetApiV1HomeQueryKey(),
            });
            void queryClient.invalidateQueries({
              queryKey: getGetApiV1AiQuotasQueryKey(),
            });
          },
          onStreamError: (error) => {
            if (!mountedRef.current || abortRef.current !== controller) return;
            dispatchPanel({ type: "sseFail" });
            setStreamedMarkdown("");
            setStreamError(error.message);
          },
        });
      } catch (err) {
        if (mountedRef.current && abortRef.current === controller && !isAbortError(err)) {
          dispatchPanel({ type: "sseFail" });
          setStreamedMarkdown("");
          setStreamError(extractStreamErrorMessage(err));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          if (mountedRef.current) {
            if (panelMachineRef.current.sseActive) {
              dispatchPanel({ type: "sseComplete" });
            }
            setIsStreaming(false);
          }
        }
      }
    },
    [chapter.id, dispatchPanel, pathId, queryClient],
  );

  if (!reached) {
    return null;
  }

  const displayMarkdown = isStreaming
    ? streamedMarkdown
    : (cachedData?.summaryMarkdown ??
      (streamedMarkdown.trim().length > 0 ? streamedMarkdown : null));

  return (
    <div
      className={isChapterComplete ? "border-rule border-b py-3" : "border-rule border-b py-2.5"}
    >
      {isChapterComplete ? (
        <div className="bg-accent-wash border-rule flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <p className="text-ink text-sm text-pretty">
              {hasCachedSummary
                ? "Chapter complete. Your Chapter Summary is ready to review."
                : "Chapter complete. Distill its Steps and your Notes into a Chapter Summary."}
            </p>
            {isStreaming ? (
              <ThinkingDots
                label={hasCachedSummary ? "Regenerating…" : "Generating…"}
                size="sm"
                tone="accent"
              />
            ) : effectiveGeneratedAt ? (
              <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                {formatBadgeDate(effectiveGeneratedAt, timeZone)}
              </span>
            ) : null}
          </div>

          {isStreaming ? (
            <Button
              onClick={() => {
                setOpen(true);
              }}
              ref={triggerRef}
              type="button"
              variant="line"
            >
              Open
            </Button>
          ) : hasCachedSummary ? (
            <Button
              onClick={() => {
                setOpen(true);
                setQueryEnabled(true);
              }}
              ref={triggerRef}
              type="button"
              variant="line"
            >
              Review Chapter Summary
            </Button>
          ) : (
            <Button
              onClick={() => {
                void startGeneration(false);
              }}
              ref={triggerRef}
              type="button"
              variant="go"
            >
              Generate Chapter Summary
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <span className="text-ink text-sm font-medium">Chapter Summary</span>
            {isStreaming ? (
              <ThinkingDots
                label={hasCachedSummary ? "Regenerating…" : "Generating…"}
                size="sm"
                tone="graphite"
              />
            ) : effectiveGeneratedAt ? (
              <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                {formatBadgeDate(effectiveGeneratedAt, timeZone)}
              </span>
            ) : null}
          </div>

          <Button
            onClick={() => {
              if (isStreaming) {
                setOpen(true);
                return;
              }
              if (hasCachedSummary) {
                setOpen(true);
                setQueryEnabled(true);
                return;
              }
              void startGeneration(false);
            }}
            ref={triggerRef}
            type="button"
            variant="line"
          >
            {showOpenAction ? "Open" : "Generate"}
          </Button>
        </div>
      )}

      {!open && streamError ? (
        <div
          className="bg-alarm-wash text-alarm mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-sm"
          role="alert"
        >
          <span>{streamError}</span>
          <Button
            className="h-8 px-3 text-xs md:h-8 md:px-3 md:text-xs"
            onClick={() => {
              void startGeneration(hasCachedSummary);
            }}
            type="button"
            variant="line"
          >
            Try again
          </Button>
        </div>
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
              <DialogTitle>Chapter Summary</DialogTitle>
              <DialogDescription className="mt-0.5 truncate">{chapter.title}</DialogDescription>
              {isStreaming ? (
                <div className="mt-1.5">
                  <StreamingIndicator isRegenerating={hasCachedSummary} />
                </div>
              ) : effectiveGeneratedAt ? (
                <p className="text-pencil mt-1 font-mono text-xs font-medium tracking-normal tabular-nums">
                  Generated {formatBadgeDate(effectiveGeneratedAt, timeZone)}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {displayMarkdown !== null || isStreaming || hasCachedSummary ? (
                <Button
                  busy={isStreaming}
                  disabled={isStreaming}
                  onClick={() => {
                    void startGeneration(true);
                  }}
                  type="button"
                  variant="line"
                >
                  Regenerate
                </Button>
              ) : null}
              <DialogCloseButton closeLabel="Close Chapter Summary" />
            </div>
          </DialogReadingHeader>

          <DialogReadingBody>
            {streamError ? (
              <div
                className="bg-alarm-wash text-alarm mb-4 rounded-md px-3 py-2.5 text-sm"
                role="alert"
              >
                {streamError}
              </div>
            ) : null}

            {summaryQuery.isError && !isStreaming && !displayMarkdown ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-alarm text-sm" role="alert">
                  Couldn’t load Chapter Summary.
                </p>
                <Button
                  onClick={() => {
                    void summaryQuery.refetch();
                  }}
                  type="button"
                  variant="line"
                >
                  Reload
                </Button>
              </div>
            ) : summaryQuery.isPending && queryEnabled && !isStreaming && !displayMarkdown ? (
              <SkeletonRegion className="space-y-2.5" label="Loading Chapter Summary">
                <SkeletonBar className="h-3.5 w-[44%]" />
                <SkeletonBar className="h-3 w-[90%]" />
                <SkeletonBar className="h-3 w-[72%]" />
              </SkeletonRegion>
            ) : displayMarkdown !== null || isStreaming ? (
              <div className="space-y-4">
                {displayMarkdown ? (
                  <MarkdownContent content={displayMarkdown} />
                ) : isStreaming ? (
                  <div aria-hidden="true" className="space-y-2.5">
                    <SkeletonBar className="h-3.5 w-[42%]" />
                    <SkeletonBar className="h-3 w-[88%]" />
                    <SkeletonBar className="h-3 w-[68%]" />
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-graphite text-sm text-pretty">
                  Synthesize this Chapter’s Steps, Study Briefs, and your Notes into a revision
                  sheet.
                </p>
                <Button
                  onClick={() => {
                    void startGeneration(false);
                  }}
                  type="button"
                  variant="go"
                >
                  {streamError ? "Try again" : "Generate Chapter Summary"}
                </Button>
              </div>
            )}
          </DialogReadingBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}

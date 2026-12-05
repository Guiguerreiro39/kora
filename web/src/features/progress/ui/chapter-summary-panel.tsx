import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  type ChapterSummaryData,
  type StreamChapterSummaryError,
  streamChapterSummary,
  useChapterSummary,
} from "@/features/progress/api/chapter-summary";
import { isChapterReached } from "@/features/progress/model/selectors";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1ChaptersChapterIdSummaryQueryKey,
  getGetApiV1PathsPathIdQueryKey,
} from "@/shared/api/generated/endpoints";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import { DEFAULT_TIME_ZONE, formatBadgeDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { DisclosurePanel } from "@/shared/ui/disclosure";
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

function StreamingIndicator() {
  return (
    <div
      aria-live="polite"
      className="text-graphite flex items-center gap-2 text-xs"
      data-slot="summary-streaming-indicator"
      role="status"
    >
      <svg
        aria-hidden="true"
        className="text-accent size-3.5 shrink-0 motion-safe:animate-spin"
        fill="none"
        viewBox="0 0 24 24"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeWidth="2.2"
        />
        <path
          d="M21 12a9 9 0 0 0-9-9"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2.2"
        />
      </svg>
      <span>Generating Chapter Summary…</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        <span
          className="bg-accent size-1 rounded-full motion-safe:animate-pulse"
          style={{ animationDelay: "0ms" }}
        />
        <span
          className="bg-accent size-1 rounded-full motion-safe:animate-pulse"
          style={{ animationDelay: "180ms" }}
        />
        <span
          className="bg-accent size-1 rounded-full motion-safe:animate-pulse"
          style={{ animationDelay: "360ms" }}
        />
      </span>
    </div>
  );
}

export function ChapterSummaryPanel({
  pathId,
  chapter,
  timeZone = DEFAULT_TIME_ZONE,
}: ChapterSummaryPanelProps) {
  const queryClient = useQueryClient();
  const panelId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [queryEnabled, setQueryEnabled] = React.useState(false);
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [streamedMarkdown, setStreamedMarkdown] = React.useState("");
  const [streamError, setStreamError] = React.useState<string | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  const reached = isChapterReached(chapter);
  const summaryQuery = useChapterSummary(chapter.id, { enabled: reached && queryEnabled });

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const cachedData: ChapterSummaryData | undefined = summaryQuery.data;
  const effectiveGeneratedAt = cachedData?.summaryGeneratedAt ?? chapter.summaryGeneratedAt;
  const hasCachedSummary = Boolean(
    cachedData?.summaryMarkdown ?? (!summaryQuery.data && chapter.summaryGeneratedAt),
  );
  const isChapterComplete = chapter.total > 0 && chapter.done === chapter.total;

  const startGeneration = React.useCallback(
    async (regenerate: boolean) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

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
            if (abortRef.current !== controller) return;
            setStreamedMarkdown((prev) => prev + delta);
          },
          onDone: ({ summary }) => {
            if (abortRef.current !== controller) return;
            queryClient.setQueryData(
              getGetApiV1ChaptersChapterIdSummaryQueryKey(chapter.id),
              summary,
            );
            void queryClient.invalidateQueries({
              queryKey: getGetApiV1PathsPathIdQueryKey(pathId),
            });
            void queryClient.invalidateQueries({
              queryKey: getGetApiV1AiQuotasQueryKey(),
            });
          },
          onStreamError: (error) => {
            if (abortRef.current !== controller) return;
            setStreamedMarkdown("");
            setStreamError(error.message);
          },
        });
      } catch (err) {
        if (abortRef.current === controller && !isAbortError(err)) {
          setStreamedMarkdown("");
          setStreamError(extractStreamErrorMessage(err));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsStreaming(false);
        }
      }
    },
    [chapter.id, pathId, queryClient],
  );

  if (!reached) {
    return null;
  }

  const displayMarkdown = isStreaming
    ? streamedMarkdown
    : (cachedData?.summaryMarkdown ??
      (streamedMarkdown.trim().length > 0 ? streamedMarkdown : null));

  return (
    <div className="border-rule border-b">
      {isChapterComplete && !open ? (
        <div className="bg-accent-wash border-rule my-3 flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-3">
          <p className="text-ink text-sm text-pretty">
            {hasCachedSummary
              ? "Chapter complete. Your Chapter Summary is ready to review."
              : "Chapter complete. Distill its Steps and your Notes into a Chapter Summary."}
          </p>
          {hasCachedSummary ? (
            <Button
              onClick={() => {
                setOpen(true);
                setQueryEnabled(true);
              }}
              type="button"
              variant="line"
            >
              Review Chapter Summary
            </Button>
          ) : (
            <Button
              onClick={() => {
                if (isStreaming) {
                  setOpen(true);
                  return;
                }
                void startGeneration(false);
              }}
              type="button"
              variant="go"
            >
              Generate Chapter Summary
            </Button>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          aria-controls={panelId}
          aria-expanded={open}
          className="text-graphite hover:text-ink flex min-h-[var(--hit)] cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-sm transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
          onClick={() => {
            setOpen((prev) => {
              const next = !prev;
              if (next) {
                setQueryEnabled(true);
              }
              return next;
            });
          }}
          type="button"
        >
          <svg
            aria-hidden="true"
            className={cn(
              "size-[14px] shrink-0 transition-transform duration-[var(--t-press)] ease-out motion-reduce:transition-none",
              open && "rotate-180",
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
          <span>Chapter Summary</span>
          {effectiveGeneratedAt ? (
            <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
              {formatBadgeDate(effectiveGeneratedAt, timeZone)}
            </span>
          ) : null}
        </button>
      </div>

      <DisclosurePanel id={panelId} open={open}>
        <div className="border-rule border-t py-4">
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
          ) : summaryQuery.isPending && queryEnabled && !isStreaming ? (
            <SkeletonRegion className="space-y-2.5" label="Loading Chapter Summary">
              <SkeletonBar className="h-3.5 w-[44%] motion-safe:animate-pulse" />
              <SkeletonBar className="h-3 w-[90%] motion-safe:animate-pulse" />
              <SkeletonBar className="h-3 w-[72%] motion-safe:animate-pulse" />
            </SkeletonRegion>
          ) : displayMarkdown !== null || isStreaming ? (
            <div className="space-y-4">
              {isStreaming ? <StreamingIndicator /> : null}

              {displayMarkdown ? (
                <MarkdownContent content={displayMarkdown} />
              ) : isStreaming ? (
                <div aria-hidden="true" className="space-y-2.5">
                  <SkeletonBar className="h-3.5 w-[42%] motion-safe:animate-pulse" />
                  <SkeletonBar className="h-3 w-[88%] motion-safe:animate-pulse" />
                  <SkeletonBar className="h-3 w-[68%] motion-safe:animate-pulse" />
                </div>
              ) : null}

              <div className="border-rule flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <p className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                  {effectiveGeneratedAt
                    ? `Generated ${formatBadgeDate(effectiveGeneratedAt, timeZone)}`
                    : isStreaming
                      ? "Streaming…"
                      : null}
                </p>
                <Button
                  aria-busy={isStreaming}
                  disabled={isStreaming}
                  onClick={() => {
                    void startGeneration(true);
                  }}
                  type="button"
                  variant="line"
                >
                  Regenerate
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-graphite text-sm text-pretty">
                Synthesize this Chapter’s Steps, Study Briefs, and your Notes into a revision sheet.
              </p>
              <Button
                onClick={() => {
                  void startGeneration(false);
                }}
                type="button"
                variant="line"
              >
                Generate Chapter Summary
              </Button>
            </div>
          )}
        </div>
      </DisclosurePanel>
    </div>
  );
}

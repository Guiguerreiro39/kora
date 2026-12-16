import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import {
  type DraftPathData,
  type IntakeData,
  type IntakeMessageData,
  type StreamIntakeMessageError,
  streamIntakeMessage,
  streamIntakeOpener,
  type UrlVerificationSummaryData,
  useActiveIntakes,
  useCreateIntake,
  useDiscardIntake,
  useGenerateDraftPath,
  useIntake,
  useStartPathFromIntake,
} from "@/features/intakes/api/intakes";
import {
  computeDraftPathDiff,
  type DraftPathDiff,
  resolveSelectedChapterKeyAfterRevision,
} from "@/features/intakes/model/draft-path-diff";
import {
  BRANCHING_QUICK_REVISION_CHIPS,
  EMPTY_CONTEXT_SELECTION,
  EXPERIENCE_OPTIONS,
  FOCUS_OPTIONS,
  type IntakeContextSelection,
  LINEAR_QUICK_REVISION_CHIPS,
  PACE_OPTIONS,
  type QuickRevisionChip,
  STARTER_TOPICS,
} from "@/features/intakes/model/intake-presets";
import { DraftPathPreview } from "@/features/intakes/ui/draft-path-preview";
import { IntakeBriefPanel } from "@/features/intakes/ui/intake-brief-panel";
import { IntakeChatComposer } from "@/features/intakes/ui/intake-chat-composer";
import {
  DraftPathGeneratingView,
  DraftPathRefiningBanner,
  IntakeSpinner,
} from "@/features/intakes/ui/intake-loaders";
import { IntakeMessageList } from "@/features/intakes/ui/intake-message-list";
import { IntakeStepper } from "@/features/intakes/ui/intake-stepper";
import { decodeApiError } from "@/shared/api/contracts";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1HomeQueryKey,
  getGetApiV1IntakesIntakeIdQueryKey,
  getGetApiV1IntakesQueryKey,
} from "@/shared/api/generated/endpoints";
import type { StructurePreference } from "@/shared/api/generated/models/structurePreference";
import { hasBranchingTopology } from "@/shared/lib/skill-tree-layout";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

export interface NewPathPageProps {
  intakeId?: string;
  initialTopic?: string;
}

function formatErrorMessage(err: unknown, fallback: string): string {
  if (
    err &&
    typeof err === "object" &&
    "message" in err &&
    typeof (err as StreamIntakeMessageError).message === "string"
  ) {
    return (err as StreamIntakeMessageError).message;
  }
  const decoded = decodeApiError(err);
  return decoded.message || fallback;
}

function formatMessageCount(count: number): string {
  return `${count} ${count === 1 ? "message" : "messages"}`;
}

function ChatBubbleIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.6}
      viewBox="0 0 24 24"
    >
      <path d="M21 12a8 8 0 0 1-8 8H5l-2 2v-6a8 8 0 1 1 18-4Z" />
    </svg>
  );
}

interface DraftGenerationFailedBannerProps {
  title: string;
  message: string;
  retryVariant: "go" | "line";
  isRetrying: boolean;
  disabled: boolean;
  onRetry: () => void;
  className?: string;
}

function DraftGenerationFailedBanner({
  title,
  message,
  retryVariant,
  isRetrying,
  disabled,
  onRetry,
  className,
}: DraftGenerationFailedBannerProps) {
  return (
    <div
      className={cn(
        "border-alarm bg-alarm-wash text-alarm flex shrink-0 flex-col gap-3 rounded-md border px-3.5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
      data-slot="draft-generation-failed"
      role="alert"
    >
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium">{title}</p>
        <p className="text-pretty">{message}</p>
      </div>
      <Button
        busy={isRetrying}
        className="shrink-0"
        disabled={disabled}
        onClick={onRetry}
        type="button"
        variant={retryVariant}
      >
        Retry
      </Button>
    </div>
  );
}

interface ClarifyRailContentProps {
  brief: IntakeData["brief"];
  messageCount: number;
  isReadOnly: boolean;
  isReadyToGenerate: boolean;
  canPromoteGenerate: boolean;
  isGeneratingCurrentIntake: boolean;
  isDiscardingCurrentIntake: boolean;
  isBusy: boolean;
  isActionBusy: boolean;
  onGenerateNow: () => void;
  onNavigateAllDrafts: () => void;
  onDiscardDraft: () => void;
  onStartNewIntake: () => void;
}

function ClarifyRailContent({
  brief,
  messageCount,
  isReadOnly,
  isReadyToGenerate,
  canPromoteGenerate,
  isGeneratingCurrentIntake,
  isDiscardingCurrentIntake,
  isBusy,
  isActionBusy,
  onGenerateNow,
  onNavigateAllDrafts,
  onDiscardDraft,
  onStartNewIntake,
}: ClarifyRailContentProps) {
  return (
    <>
      <dl>
        <div className="border-rule flex items-baseline justify-between gap-3 border-b py-[9px]">
          <dt className="text-graphite text-sm">Messages</dt>
          <dd className="text-ink text-right font-mono text-sm font-medium tracking-normal tabular-nums">
            {messageCount}
          </dd>
        </div>
      </dl>

      <IntakeBriefPanel
        brief={brief}
        className="mt-3"
        emptyLabel="Details fill in as you clarify your goals."
      />

      <section aria-label="Intake actions" className="mt-4 space-y-3">
        {!isReadOnly ? (
          <>
            <p className="text-graphite text-xs text-pretty">
              {isReadyToGenerate
                ? "Scope is ready. Generate your Draft Path now or keep refining in chat."
                : "Skip ahead anytime or keep answering to sharpen your Intake Brief."}
            </p>
            <Button
              busy={isGeneratingCurrentIntake}
              className="w-full"
              disabled={isBusy || (!isReadyToGenerate && messageCount === 0)}
              onClick={onGenerateNow}
              type="button"
              variant={canPromoteGenerate ? "go" : "line"}
            >
              Generate Draft Path
            </Button>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                className="px-0 text-xs md:px-0 md:text-xs"
                disabled={isBusy}
                onClick={onNavigateAllDrafts}
                type="button"
                variant="text"
              >
                All drafts
              </Button>
              <Button
                busy={isDiscardingCurrentIntake}
                className="hover:text-alarm px-0 text-xs md:px-0 md:text-xs"
                disabled={isActionBusy}
                onClick={onDiscardDraft}
                type="button"
                variant="text"
              >
                Discard draft
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <Button className="w-full" onClick={onStartNewIntake} type="button" variant="line">
              Start a new Intake
            </Button>
            <div>
              <Button
                className="px-0 text-xs md:px-0 md:text-xs"
                disabled={isBusy}
                onClick={onNavigateAllDrafts}
                type="button"
                variant="text"
              >
                All drafts
              </Button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

export function NewPathPage({ intakeId, initialTopic }: NewPathPageProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const activeIntakesQuery = useActiveIntakes({ enabled: !intakeId });
  const createIntake = useCreateIntake();
  const generateDraft = useGenerateDraftPath();
  const discardIntake = useDiscardIntake();
  const startPath = useStartPathFromIntake();

  const [topicInput, setTopicInput] = React.useState(initialTopic ?? "");
  const [contextSelection, setContextSelection] =
    React.useState<IntakeContextSelection>(EMPTY_CONTEXT_SELECTION);
  const activeIntakeIdRef = React.useRef<string | undefined>(intakeId);
  activeIntakeIdRef.current = intakeId;
  const [intake, setIntake] = React.useState<IntakeData | null>(null);
  const intakeRef = React.useRef<IntakeData | null>(null);
  intakeRef.current = intake;
  const [isStreaming, setIsStreaming] = React.useState(false);
  const isWaitingForIntake = Boolean(intakeId && intake?.id !== intakeId);
  const loadedIntakeQuery = useIntake(intakeId, {
    enabled: Boolean(intakeId),
    refetchInterval: (query) => {
      const current = query.state.data;
      if (intakeId && current?.id === intakeId && current.generationStatus === "generating") {
        return 1500;
      }
      return false;
    },
  });
  const showResumedIntakeSkeleton = useDelayedPending(
    Boolean(isWaitingForIntake && !loadedIntakeQuery.isError),
  );
  const [messages, setMessages] = React.useState<readonly IntakeMessageData[]>([]);
  const [draftPath, setDraftPath] = React.useState<DraftPathData | null>(null);
  const [verificationSummary, setVerificationSummary] =
    React.useState<UrlVerificationSummaryData | null>(null);
  const [replyInput, setReplyInput] = React.useState("");
  const [streamingReply, setStreamingReply] = React.useState<string | null>(null);
  const [discardingId, setDiscardingId] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [openerError, setOpenerError] = React.useState<string | null>(null);
  const [isClarifySheetOpen, setIsClarifySheetOpen] = React.useState(false);
  const [isRefineChatOpen, setIsRefineChatOpen] = React.useState(false);
  const [draftDiff, setDraftDiff] = React.useState<DraftPathDiff | null>(null);
  const [selectedChapterKey, setSelectedChapterKey] = React.useState<string | null>(null);
  const [hasPendingSheetDiff, setHasPendingSheetDiff] = React.useState(false);

  const topicInputId = React.useId();
  const replyInputId = React.useId();
  const abortRef = React.useRef<AbortController | null>(null);
  const isStreamingRef = React.useRef(false);
  const openerAttemptedForIdRef = React.useRef<Set<string>>(new Set());
  const openerInFlightIdRef = React.useRef<string | null>(null);
  const pendingRevisionSnapshotRef = React.useRef<DraftPathData | null>(null);
  const draftPathRef = React.useRef<DraftPathData | null>(null);
  draftPathRef.current = draftPath;
  const selectedChapterKeyRef = React.useRef<string | null>(null);
  selectedChapterKeyRef.current = selectedChapterKey;
  const isRefineChatOpenRef = React.useRef(false);
  isRefineChatOpenRef.current = isRefineChatOpen;
  const shouldFocusRefineComposerRef = React.useRef(false);
  const refineComposerRef = React.useRef<HTMLTextAreaElement | null>(null);
  const draftDiffRegionRef = React.useRef<HTMLDivElement | null>(null);

  const clearRevisionDiffState = React.useCallback((options?: { preserveSelection?: boolean }) => {
    pendingRevisionSnapshotRef.current = null;
    setDraftDiff(null);
    setHasPendingSheetDiff(false);
    if (!options?.preserveSelection) {
      setSelectedChapterKey(null);
    }
  }, []);

  const applyDraftRevisionResult = React.useCallback(
    (nextDraft: DraftPathData | null, options?: { clearIfUnchanged?: boolean }) => {
      const previousDraft = pendingRevisionSnapshotRef.current;
      pendingRevisionSnapshotRef.current = null;

      if (!nextDraft) {
        setSelectedChapterKey(null);
        if (options?.clearIfUnchanged) {
          setDraftDiff(null);
          setHasPendingSheetDiff(false);
        }
        return;
      }

      if (previousDraft) {
        const computedDiff = computeDraftPathDiff(previousDraft, nextDraft);
        const hasChanges =
          computedDiff !== null &&
          (computedDiff.kind === "replaced" ||
            computedDiff.hasChapterChanges ||
            computedDiff.pathMetadataUpdated);

        if (hasChanges && computedDiff) {
          setDraftDiff(computedDiff);
          setSelectedChapterKey(
            resolveSelectedChapterKeyAfterRevision(
              selectedChapterKeyRef.current,
              nextDraft,
              computedDiff,
            ),
          );
          if (isRefineChatOpenRef.current) {
            setHasPendingSheetDiff(true);
          }
          return;
        }

        setSelectedChapterKey(
          resolveSelectedChapterKeyAfterRevision(selectedChapterKeyRef.current, nextDraft, null),
        );
        if (options?.clearIfUnchanged) {
          setDraftDiff(null);
          setHasPendingSheetDiff(false);
        }
        return;
      }

      setSelectedChapterKey(
        resolveSelectedChapterKeyAfterRevision(selectedChapterKeyRef.current, nextDraft, null),
      );
    },
    [],
  );

  React.useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      openerAttemptedForIdRef.current.clear();
    };
  }, []);

  const prevIntakeIdRef = React.useRef<string | undefined>(intakeId);

  // Reset local workspace state when returning to /new or switching directly to another ?intakeId=
  React.useEffect(() => {
    const prevIntakeId = prevIntakeIdRef.current;
    prevIntakeIdRef.current = intakeId;

    if (prevIntakeId && prevIntakeId !== intakeId) {
      openerAttemptedForIdRef.current.delete(prevIntakeId);
    }

    const switchedTarget = intakeId !== prevIntakeId && intakeRef.current?.id !== intakeId;
    const mismatchedIntake = Boolean(intakeRef.current && intakeRef.current.id !== intakeId);
    if (!intakeId || switchedTarget || mismatchedIntake) {
      abortRef.current?.abort();
      abortRef.current = null;
      isStreamingRef.current = false;
      intakeRef.current = null;
      setIntake(null);
      setMessages([]);
      setDraftPath(null);
      setVerificationSummary(null);
      setReplyInput("");
      setStreamingReply(null);
      setIsStreaming(false);
      setErrorMessage(null);
      setOpenerError(null);
      setIsClarifySheetOpen(false);
      setIsRefineChatOpen(false);
      clearRevisionDiffState();
      openerInFlightIdRef.current = null;
    }
  }, [clearRevisionDiffState, intakeId]);

  // Sync topic prefill from URL query param when arriving via /new?topic=...
  React.useEffect(() => {
    if (!intakeId && initialTopic !== undefined) {
      setTopicInput(initialTopic);
    }
  }, [intakeId, initialTopic]);

  // Hydrate workspace from persisted server Intake when /new?intakeId=... loads
  React.useEffect(() => {
    if (!intakeId || !loadedIntakeQuery.data || isStreamingRef.current) {
      return;
    }
    const fetched = loadedIntakeQuery.data;
    if (fetched.id !== intakeId) {
      return;
    }
    const wasGenerating =
      intakeRef.current?.id === intakeId && intakeRef.current.generationStatus === "generating";
    intakeRef.current = fetched;
    setIntake(fetched);
    setMessages(fetched.messages);
    setDraftPath(fetched.draftPath);
    if (wasGenerating && fetched.generationStatus !== "generating") {
      if (fetched.generationStatus === "failed") {
        pendingRevisionSnapshotRef.current = null;
      } else {
        applyDraftRevisionResult(fetched.draftPath, { clearIfUnchanged: true });
      }
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
      });
      void queryClient.invalidateQueries({
        queryKey: getGetApiV1HomeQueryKey(),
      });
    } else if (fetched.generationStatus === "failed") {
      pendingRevisionSnapshotRef.current = null;
    } else if (fetched.draftPath) {
      setSelectedChapterKey((prev) =>
        resolveSelectedChapterKeyAfterRevision(prev, fetched.draftPath, null),
      );
    }
  }, [applyDraftRevisionResult, intakeId, loadedIntakeQuery.data, queryClient]);

  const currentIntakeId = intake?.id ?? intakeId;
  const isGeneratingCurrentIntake =
    generateDraft.isPending &&
    Boolean(currentIntakeId) &&
    generateDraft.variables?.intakeId === currentIntakeId;
  const isStartingCurrentPath =
    startPath.isPending && Boolean(currentIntakeId) && startPath.variables === currentIntakeId;
  const isDiscardingCurrentTarget =
    discardIntake.isPending && (!currentIntakeId || discardIntake.variables === currentIntakeId);
  const isServerGenerating = intake?.generationStatus === "generating";
  const isActionBusy =
    isStreaming || isGeneratingCurrentIntake || isDiscardingCurrentTarget || isStartingCurrentPath;
  const isBusy = isActionBusy || Boolean(isServerGenerating);

  React.useEffect(() => {
    if (draftPath || isServerGenerating || isGeneratingCurrentIntake) {
      setIsClarifySheetOpen(false);
    }
  }, [draftPath, isGeneratingCurrentIntake, isServerGenerating]);

  const runIntakeOpener = React.useCallback(
    async (targetIntakeId: string) => {
      if (openerInFlightIdRef.current === targetIntakeId || isStreamingRef.current) {
        return;
      }

      openerAttemptedForIdRef.current.add(targetIntakeId);
      openerInFlightIdRef.current = targetIntakeId;
      setOpenerError(null);
      setErrorMessage(null);
      void queryClient.cancelQueries({
        queryKey: getGetApiV1IntakesIntakeIdQueryKey(targetIntakeId),
      });

      isStreamingRef.current = true;
      setIsStreaming(true);
      setStreamingReply("");

      const controller = new AbortController();
      abortRef.current = controller;
      let completed = false;
      let streamErrored = false;

      try {
        await streamIntakeOpener(targetIntakeId, {
          queryClient,
          signal: controller.signal,
          onChunk: (delta) => {
            if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
            setStreamingReply((prev) => (prev ?? "") + delta);
          },
          onBrief: (nextBrief) => {
            if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
            setIntake((prev) => {
              if (!prev || prev.id !== targetIntakeId) return prev;
              const updated = { ...prev, brief: nextBrief };
              intakeRef.current = updated;
              return updated;
            });
          },
          onDone: ({ intake: updatedIntake }) => {
            if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
            completed = true;
            intakeRef.current = updatedIntake;
            setIntake(updatedIntake);
            setMessages(updatedIntake.messages);
            setDraftPath(updatedIntake.draftPath);
            if (updatedIntake.messages.length === 0) {
              setOpenerError(
                "Could not load Kora's opening message. You can retry or send a message below.",
              );
            }
          },
          onStreamError: (streamErr) => {
            if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
            streamErrored = true;
            setOpenerError(streamErr.message);
          },
        });
        if (
          !controller.signal.aborted &&
          activeIntakeIdRef.current === targetIntakeId &&
          !completed &&
          !streamErrored &&
          (intakeRef.current?.messages.length ?? 0) === 0
        ) {
          setOpenerError(
            "Could not load Kora's opening message. You can retry or send a message below.",
          );
        }
        void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          openerAttemptedForIdRef.current.delete(targetIntakeId);
        } else if (activeIntakeIdRef.current === targetIntakeId) {
          setOpenerError(
            formatErrorMessage(
              err,
              "Could not load Kora's opening message. You can retry or send a message below.",
            ),
          );
        }
      } finally {
        if (openerInFlightIdRef.current === targetIntakeId) {
          openerInFlightIdRef.current = null;
        }
        if (abortRef.current === controller) {
          abortRef.current = null;
          isStreamingRef.current = false;
          setIsStreaming(false);
          setStreamingReply(null);
        }
      }
    },
    [queryClient],
  );

  // Automatically trigger Turn 1 AI opener once when Stage 2 opens with 0 messages
  React.useEffect(() => {
    if (
      !intakeId ||
      !intake ||
      intake.id !== intakeId ||
      intake.status !== "in_progress" ||
      intake.messages.length > 0 ||
      intake.draftPath !== null ||
      intake.generationStatus === "generating" ||
      isStreamingRef.current ||
      openerAttemptedForIdRef.current.has(intakeId)
    ) {
      return;
    }
    void runIntakeOpener(intakeId);
  }, [intakeId, intake, runIntakeOpener]);

  async function streamLearnerMessage(
    targetIntakeId: string,
    trimmed: string,
    options: { baseMessageCount: number; restoreReplyOnFailure: boolean },
  ) {
    setErrorMessage(null);
    setOpenerError(null);
    void queryClient.cancelQueries({
      queryKey: getGetApiV1IntakesIntakeIdQueryKey(targetIntakeId),
    });

    const optimisticUserMessage: IntakeMessageData = {
      id: `local-${Date.now()}`,
      role: "user",
      content: trimmed,
      orderIndex: options.baseMessageCount,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMessage]);
    isStreamingRef.current = true;
    setIsStreaming(true);
    setStreamingReply("");

    const controller = new AbortController();
    abortRef.current = controller;
    let completed = false;
    let streamErrored = false;

    try {
      await streamIntakeMessage(targetIntakeId, trimmed, {
        queryClient,
        signal: controller.signal,
        onChunk: (delta) => {
          if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
          setStreamingReply((prev) => (prev ?? "") + delta);
        },
        onBrief: (nextBrief) => {
          if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
          setIntake((prev) => {
            if (!prev || prev.id !== targetIntakeId) return prev;
            const updated = { ...prev, brief: nextBrief };
            intakeRef.current = updated;
            return updated;
          });
        },
        onDraft: (nextDraft, summary) => {
          if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
          setDraftPath(nextDraft);
          applyDraftRevisionResult(nextDraft, { clearIfUnchanged: false });
          setVerificationSummary(summary ?? null);
        },
        onDone: ({ intake: updatedIntake, verificationSummary: summary }) => {
          if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
          completed = true;
          intakeRef.current = updatedIntake;
          setIntake(updatedIntake);
          setMessages(updatedIntake.messages);
          setDraftPath(updatedIntake.draftPath);
          if (summary) {
            setVerificationSummary(summary);
          }
          if (updatedIntake.generationStatus === "failed") {
            pendingRevisionSnapshotRef.current = null;
          } else if (updatedIntake.generationStatus !== "generating") {
            applyDraftRevisionResult(updatedIntake.draftPath, { clearIfUnchanged: false });
          }
        },
        onStreamError: (streamErr) => {
          if (controller.signal.aborted || activeIntakeIdRef.current !== targetIntakeId) return;
          streamErrored = true;
          setErrorMessage(streamErr.message);
        },
      });
      if (
        !controller.signal.aborted &&
        activeIntakeIdRef.current === targetIntakeId &&
        !completed
      ) {
        pendingRevisionSnapshotRef.current = null;
        if (!streamErrored) {
          setErrorMessage("Streaming reply ended unexpectedly. Please try again.");
        }
        setMessages((prev) => prev.filter((msg) => msg.id !== optimisticUserMessage.id));
        if (options.restoreReplyOnFailure) {
          setReplyInput(trimmed);
        }
      }
      void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
    } catch (err) {
      if (
        !(err instanceof DOMException && err.name === "AbortError") &&
        activeIntakeIdRef.current === targetIntakeId
      ) {
        pendingRevisionSnapshotRef.current = null;
        setErrorMessage(formatErrorMessage(err, "Could not send your reply. Please try again."));
        setMessages((prev) => prev.filter((msg) => msg.id !== optimisticUserMessage.id));
        if (options.restoreReplyOnFailure) {
          setReplyInput(trimmed);
        }
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        isStreamingRef.current = false;
        setIsStreaming(false);
        setStreamingReply(null);
      }
    }
  }

  async function handleStartIntake(e: React.FormEvent) {
    e.preventDefault();
    const originIntakeId = activeIntakeIdRef.current;
    const trimmedTopic = topicInput.trim();
    if (!trimmedTopic) {
      setErrorMessage("Enter a topic or goal to start your Intake.");
      return;
    }
    setErrorMessage(null);

    try {
      const created = await createIntake.mutateAsync({
        topic: trimmedTopic,
        experience: contextSelection.experience,
        pace: contextSelection.pace,
        focus: contextSelection.focus,
      });
      if (activeIntakeIdRef.current !== originIntakeId) {
        return;
      }
      setTopicInput("");
      setContextSelection(EMPTY_CONTEXT_SELECTION);
      intakeRef.current = created;
      setIntake(created);
      setMessages(created.messages);
      setDraftPath(created.draftPath);
      setVerificationSummary(null);
      clearRevisionDiffState();
      setIsClarifySheetOpen(false);
      setIsRefineChatOpen(false);
      await navigate({
        to: "/new",
        search: { intakeId: created.id },
        replace: true,
      });
    } catch (err) {
      if (activeIntakeIdRef.current !== originIntakeId) {
        return;
      }
      setErrorMessage(formatErrorMessage(err, "Could not start Intake. Please try again."));
    }
  }

  async function handleResumeDraft(targetIntakeId: string) {
    setErrorMessage(null);
    setVerificationSummary(null);
    clearRevisionDiffState();
    setIsClarifySheetOpen(false);
    setIsRefineChatOpen(false);
    await navigate({
      to: "/new",
      search: { intakeId: targetIntakeId },
    });
  }

  async function handleDiscardDraft(targetIntakeId: string, returnToList: boolean) {
    if (isActionBusy) {
      return;
    }
    const originIntakeId = activeIntakeIdRef.current;
    setErrorMessage(null);
    setDiscardingId(targetIntakeId);

    try {
      await discardIntake.mutateAsync(targetIntakeId);
      if (activeIntakeIdRef.current !== originIntakeId) {
        return;
      }
      if (returnToList) {
        clearRevisionDiffState();
        setIsClarifySheetOpen(false);
        setIsRefineChatOpen(false);
        await navigate({
          to: "/new",
          search: {},
          replace: true,
        });
      }
    } catch (err) {
      if (activeIntakeIdRef.current !== originIntakeId) {
        return;
      }
      setErrorMessage(formatErrorMessage(err, "Could not discard this draft. Please try again."));
    } finally {
      setDiscardingId((prev) => (prev === targetIntakeId ? null : prev));
    }
  }

  const handleRefineChapter = React.useCallback((chapter: DraftPathData["chapters"][number]) => {
    const prefix = `Regarding "${chapter.title}": `;
    shouldFocusRefineComposerRef.current = true;
    setReplyInput(prefix);
    setHasPendingSheetDiff(false);
    setIsRefineChatOpen(true);
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => {
        const el = refineComposerRef.current;
        if (el) {
          el.focus();
          const len = prefix.length;
          el.setSelectionRange(len, len);
        }
      });
    }
  }, []);

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (intake?.status !== "in_progress" || isBusy) {
      return;
    }

    const trimmed = replyInput.trim();
    if (!trimmed) {
      return;
    }

    pendingRevisionSnapshotRef.current = draftPathRef.current;
    setReplyInput("");
    await streamLearnerMessage(intake.id, trimmed, {
      baseMessageCount: messages.length,
      restoreReplyOnFailure: true,
    });
  }

  async function requestDraftGeneration(
    targetIntakeId: string,
    instruction?: string,
    fallbackMessage = "Could not generate a Draft Path. Please try again.",
    structurePreference?: StructurePreference,
  ) {
    setErrorMessage(null);
    pendingRevisionSnapshotRef.current = draftPathRef.current;

    try {
      const accepted = await generateDraft.mutateAsync({
        intakeId: targetIntakeId,
        ...(instruction ? { instruction } : {}),
        ...(structurePreference ? { structurePreference } : {}),
      });
      if (activeIntakeIdRef.current !== targetIntakeId) {
        return;
      }
      intakeRef.current = accepted;
      setIntake(accepted);
      setMessages(accepted.messages);
      setDraftPath(accepted.draftPath);
      setVerificationSummary(null);

      if (accepted.generationStatus === "failed") {
        pendingRevisionSnapshotRef.current = null;
      } else if (accepted.generationStatus !== "generating") {
        applyDraftRevisionResult(accepted.draftPath, { clearIfUnchanged: true });
      }
    } catch (err) {
      if (activeIntakeIdRef.current !== targetIntakeId) {
        return;
      }
      pendingRevisionSnapshotRef.current = null;
      setErrorMessage(formatErrorMessage(err, fallbackMessage));
    }
  }

  async function handleQuickRevision(chip: QuickRevisionChip) {
    if (intake?.status !== "in_progress" || !draftPath || isBusy) {
      return;
    }
    if (chip.kind === "prefill") {
      setReplyInput(chip.prefillText);
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          const el = refineComposerRef.current;
          if (el) {
            el.focus();
            const len = chip.prefillText.length;
            el.setSelectionRange(len, len);
          }
        });
      } else {
        refineComposerRef.current?.focus();
      }
      return;
    }
    await requestDraftGeneration(
      intake.id,
      chip.instruction,
      "Could not revise the Draft Path. Please try again.",
      chip.structurePreference,
    );
  }

  async function handleGenerateNow() {
    if (intake?.status !== "in_progress" || isBusy) {
      return;
    }
    await requestDraftGeneration(
      intake.id,
      undefined,
      "Could not generate a Draft Path. Please try again.",
    );
  }

  async function handleStartPath() {
    if (intake?.status !== "in_progress" || !draftPath || isBusy) {
      return;
    }
    const targetIntakeId = intake.id;
    setErrorMessage(null);

    try {
      const started = await startPath.mutateAsync(targetIntakeId);
      if (activeIntakeIdRef.current !== targetIntakeId) {
        return;
      }
      clearRevisionDiffState();
      setIsClarifySheetOpen(false);
      setIsRefineChatOpen(false);
      await navigate({
        to: "/paths/$pathId",
        params: { pathId: started.pathId },
      });
    } catch (err) {
      if (activeIntakeIdRef.current !== targetIntakeId) {
        return;
      }
      setErrorMessage(formatErrorMessage(err, "Could not start this Path. Please try again."));
    }
  }

  // Loading or error state when resuming a specific Intake via URL
  if (isWaitingForIntake) {
    if (loadedIntakeQuery.isError) {
      return (
        <main className="max-w-[var(--column)] min-w-0 flex-1">
          <header className="border-rule border-b pb-5">
            <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
              Could not load Intake
            </h1>
            <p className="text-graphite mt-2 text-sm text-pretty">
              {formatErrorMessage(
                loadedIntakeQuery.error,
                "This Intake could not be found or is no longer available.",
              )}
            </p>
          </header>
          <div className="mt-5 flex items-center gap-3">
            <Button
              onClick={() => {
                void navigate({ to: "/new", search: {}, replace: true });
              }}
              type="button"
              variant="line"
            >
              Back to New Path
            </Button>
          </div>
        </main>
      );
    }

    if (!showResumedIntakeSkeleton) {
      return <main className="max-w-[var(--column)] min-w-0 flex-1" />;
    }

    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <SkeletonRegion label="Loading Intake">
          <div className="mb-5 flex items-center gap-3">
            <IntakeSpinner className="text-accent" size="sm" />
            <SkeletonBar className="h-3 w-20" />
            <SkeletonBar className="h-px w-5" />
            <SkeletonBar className="h-3 w-14" />
            <SkeletonBar className="h-px w-5" />
            <SkeletonBar className="h-3 w-28" />
          </div>
          <div className="border-rule space-y-2.5 border-b pb-5">
            <SkeletonBar className="h-3 w-16" />
            <SkeletonBar className="h-7 w-[52%]" />
            <SkeletonBar className="h-3.5 w-[72%]" />
          </div>
          <div className="mt-6 space-y-5">
            <div className="space-y-2">
              <SkeletonBar className="h-3 w-10" />
              <SkeletonBar className="h-4 w-[88%]" />
              <SkeletonBar className="h-4 w-[64%]" />
            </div>
            <div className="border-rule bg-paper-2 space-y-2 rounded-md border p-3.5">
              <SkeletonBar className="h-3 w-8" />
              <SkeletonBar className="h-4 w-[76%]" />
            </div>
            <SkeletonBar className="h-[92px] w-full rounded-md" />
          </div>
        </SkeletonRegion>
      </main>
    );
  }

  // Stage 1: Topic & goals
  if (!intake) {
    const activeIntakes = activeIntakesQuery.data?.intakes ?? [];

    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <IntakeStepper stage={1} />
        <header className="border-rule border-b pb-6">
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            New Path
          </h1>
          <p className="text-graphite mt-2 max-w-[52ch] text-pretty">
            Describe any topic or goal you want to master. Kora asks a few focused clarifying
            questions, builds a Search-grounded Draft Path with verified Resources, and lets you
            inspect and refine the full plan before starting.
          </p>
        </header>

        <form className="mt-6 space-y-4" onSubmit={handleStartIntake}>
          <div className="grid gap-1.5">
            <label className="text-ink text-sm font-medium" htmlFor={topicInputId}>
              What do you want to learn?
            </label>
            <Input
              autoComplete="off"
              disabled={createIntake.isPending}
              id={topicInputId}
              maxLength={300}
              name="topic"
              onChange={(e) => {
                setTopicInput(e.target.value);
              }}
              placeholder="e.g. PostgreSQL query tuning, I want to improve my Japanese, Rust async…"
              value={topicInput}
            />
          </div>

          <div className="space-y-2">
            <p className="text-graphite text-xs">Or start from a topic:</p>
            <div className="flex flex-wrap gap-2">
              {STARTER_TOPICS.map((starter) => {
                const isSelected = topicInput.trim() === starter;
                return (
                  <button
                    aria-pressed={isSelected}
                    className={cn(
                      "min-h-[var(--hit)] cursor-pointer rounded-md border px-3 text-sm transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[36px]",
                      isSelected
                        ? "border-accent bg-accent-wash text-ink font-medium"
                        : "border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink",
                    )}
                    disabled={createIntake.isPending}
                    key={starter}
                    onClick={() => {
                      setTopicInput(starter);
                    }}
                    type="button"
                  >
                    {starter}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-rule space-y-4 border-t pt-5">
            <div>
              <p className="text-ink text-sm font-medium">Optional context</p>
              <p className="text-graphite mt-0.5 text-xs text-pretty">
                Select any to tailor Kora’s first message right away, or skip straight to Intake.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <fieldset className="min-w-0 space-y-2 border-0 p-0">
                <legend className="text-graphite text-xs font-medium">Experience</legend>
                <div className="flex flex-wrap gap-1.5">
                  {EXPERIENCE_OPTIONS.map((option) => {
                    const isSelected = contextSelection.experience === option;
                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[36px]",
                          isSelected
                            ? "border-accent bg-accent-wash text-ink font-medium"
                            : "border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink",
                        )}
                        disabled={createIntake.isPending}
                        key={option}
                        onClick={() => {
                          setContextSelection((prev) => ({
                            ...prev,
                            experience: prev.experience === option ? null : option,
                          }));
                        }}
                        type="button"
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="min-w-0 space-y-2 border-0 p-0">
                <legend className="text-graphite text-xs font-medium">Weekly pace</legend>
                <div className="flex flex-wrap gap-1.5">
                  {PACE_OPTIONS.map((option) => {
                    const isSelected = contextSelection.pace === option;
                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[36px]",
                          isSelected
                            ? "border-accent bg-accent-wash text-ink font-medium"
                            : "border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink",
                        )}
                        disabled={createIntake.isPending}
                        key={option}
                        onClick={() => {
                          setContextSelection((prev) => ({
                            ...prev,
                            pace: prev.pace === option ? null : option,
                          }));
                        }}
                        type="button"
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="min-w-0 space-y-2 border-0 p-0">
                <legend className="text-graphite text-xs font-medium">Learning focus</legend>
                <div className="flex flex-wrap gap-1.5">
                  {FOCUS_OPTIONS.map((option) => {
                    const isSelected = contextSelection.focus === option;
                    return (
                      <button
                        aria-pressed={isSelected}
                        className={cn(
                          "min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[36px]",
                          isSelected
                            ? "border-accent bg-accent-wash text-ink font-medium"
                            : "border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink",
                        )}
                        disabled={createIntake.isPending}
                        key={option}
                        onClick={() => {
                          setContextSelection((prev) => ({
                            ...prev,
                            focus: prev.focus === option ? null : option,
                          }));
                        }}
                        type="button"
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </div>

          {errorMessage ? (
            <div
              className="border-alarm bg-alarm-wash text-alarm rounded-md border px-3 py-2.5 text-sm"
              role="alert"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              busy={createIntake.isPending}
              className="w-full sm:w-auto"
              type="submit"
              variant="go"
            >
              {createIntake.isPending ? (
                <>
                  <IntakeSpinner className="text-current" size="sm" />
                  <span>Starting Intake…</span>
                </>
              ) : (
                "Start Intake"
              )}
            </Button>
          </div>
        </form>

        {activeIntakes.length > 0 ? (
          <section aria-label="Unfinished drafts" className="border-rule mt-10 border-t pt-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">
                Unfinished drafts
              </h2>
              <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                {activeIntakes.length}
              </span>
            </div>
            <p className="text-graphite mt-1 text-sm text-pretty">
              Resume an in-progress Intake conversation or discard drafts you no longer need.
            </p>

            <ul className="border-rule mt-4 divide-y divide-[var(--rule)] border-t">
              {activeIntakes.map((item) => {
                const isDiscardingThis = discardingId === item.id;
                const displayTitle = item.draftPathTitle || item.topic || "Untitled Intake";

                return (
                  <li
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    key={item.id}
                  >
                    <div className="min-w-0">
                      <div className="text-ink truncate text-base font-medium">
                        {item.topic || displayTitle}
                      </div>
                      <div className="text-pencil mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="font-mono font-medium tabular-nums">
                          {formatMessageCount(item.messageCount)}
                        </span>
                        <span>
                          {item.generationStatus === "generating"
                            ? "Generating Draft Path…"
                            : item.hasDraftPath
                              ? "Draft Path ready"
                              : item.generationStatus === "failed"
                                ? "Generation failed"
                                : "Clarifying goals"}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        disabled={isBusy}
                        onClick={() => {
                          void handleResumeDraft(item.id);
                        }}
                        type="button"
                        variant="line"
                      >
                        Resume
                      </Button>
                      <Button
                        busy={isDiscardingThis}
                        className="hover:text-alarm"
                        disabled={isBusy}
                        onClick={() => {
                          void handleDiscardDraft(item.id, false);
                        }}
                        type="button"
                        variant="text"
                      >
                        Discard
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </main>
    );
  }

  const isReadOnly = intake.status !== "in_progress";
  const draftStepCount = draftPath
    ? draftPath.chapters.reduce((sum, ch) => sum + ch.steps.length, 0)
    : 0;
  const isReadyToGenerate = Boolean(intake.brief?.readyToGenerate);
  const canPromoteGenerate = isReadyToGenerate && !isReadOnly && !isBusy;
  const isGeneratingInitialDraft = !draftPath && (isServerGenerating || isGeneratingCurrentIntake);
  const isUpdatingDraft = isServerGenerating || isGeneratingCurrentIntake;

  // Stage 2 -> 3 transition: Dedicated animated Draft Path generating screen + Intake Brief recap
  if (isGeneratingInitialDraft) {
    return (
      <main className="min-w-0 flex-1">
        <div className="max-w-[var(--column)]">
          <IntakeStepper className="mb-3" stage={2} />
          <header className="border-rule border-b pb-4">
            <div className="mb-1 flex items-center gap-3">
              <Button
                className="h-auto px-0 text-xs md:h-auto md:text-xs"
                disabled={isActionBusy}
                onClick={() => {
                  void navigate({ to: "/new", search: {} });
                }}
                type="button"
                variant="text"
              >
                All drafts
              </Button>
            </div>
            <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
              {intake.topic ? `Intake: ${intake.topic}` : "New Path Intake"}
            </h1>
          </header>
        </div>

        <DraftPathGeneratingView
          attempts={intake.generationAttempts}
          brief={intake.brief}
          chaptersCompleted={intake.generationChaptersCompleted}
          chaptersTotal={intake.generationChaptersTotal}
          generationProgress={intake.generationProgress}
          generationStage={intake.generationStage}
          startedAt={intake.generationStartedAt}
        />
      </main>
    );
  }

  // Stage 2: Viewport-locked two-column Clarify workspace (640px main column + 48px gap + 240px right rail / mobile Sheet)
  if (!draftPath) {
    const navigateToAllDrafts = () => {
      setIsClarifySheetOpen(false);
      void navigate({ to: "/new", search: {} });
    };
    const startNewIntakeFromReadonly = () => {
      setIsClarifySheetOpen(false);
      void navigate({ to: "/new", search: {}, replace: true });
    };

    return (
      <div
        className="wide:flex-row wide:gap-12 flex min-h-0 flex-1 flex-col"
        data-slot="clarify-layout"
        data-viewport-lock="always"
      >
        <main className="flex min-h-0 w-full max-w-[var(--column)] flex-1 flex-col">
          <IntakeStepper className="mb-3 shrink-0" stage={2} />
          <header className="border-rule flex shrink-0 flex-col gap-3 border-b pb-3.5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
                {intake.topic ? `Intake: ${intake.topic}` : "New Path Intake"}
              </h1>
              <p className="text-graphite mt-1 text-sm text-pretty">
                Answer Kora’s questions to tailor your Path, or generate a Draft Path anytime.
              </p>
            </div>
            <Button
              className="wide:hidden shrink-0 self-start sm:self-auto"
              onClick={() => {
                setIsClarifySheetOpen(true);
              }}
              type="button"
              variant="line"
            >
              Brief &amp; actions
            </Button>
          </header>

          {isReadOnly ? (
            <div
              className="border-rule bg-paper-2 text-graphite mt-3 shrink-0 rounded-md border px-3.5 py-2.5 text-sm"
              role="status"
            >
              This Intake is <span className="text-ink font-medium">{intake.status}</span> and
              read-only.
            </div>
          ) : null}

          {intake.generationStatus === "failed" && !isReadOnly ? (
            <DraftGenerationFailedBanner
              className="mt-3"
              disabled={isBusy}
              isRetrying={isGeneratingCurrentIntake}
              message={intake.generationError || "Could not generate a Draft Path. Please retry."}
              onRetry={handleGenerateNow}
              retryVariant="go"
              title="Draft Path generation failed"
            />
          ) : null}

          {openerError && !isReadOnly ? (
            <div
              className="border-alarm bg-alarm-wash text-alarm mt-3 flex shrink-0 flex-col gap-3 rounded-md border px-3.5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              data-slot="opener-failed"
              role="alert"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium">Could not load opening message</p>
                <p className="text-pretty">{openerError}</p>
              </div>
              <Button
                className="shrink-0"
                disabled={isBusy}
                onClick={() => {
                  void runIntakeOpener(intake.id);
                }}
                type="button"
                variant="line"
              >
                Retry opening message
              </Button>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              className="border-alarm bg-alarm-wash text-alarm mt-3 shrink-0 rounded-md border px-3.5 py-2.5 text-sm"
              role="alert"
            >
              {errorMessage}
            </div>
          ) : null}

          <section
            aria-label="Intake conversation"
            className="mt-3 flex min-h-0 flex-1 flex-col"
            data-slot="clarify-chat-container"
          >
            <IntakeMessageList
              autoScroll={!isReadOnly}
              className="pr-1 pb-4"
              isStreaming={isStreaming}
              key={intake.id}
              messages={messages}
              scrollMode="contained"
              streamingReply={streamingReply}
            />

            {canPromoteGenerate ? (
              <div
                className="border-accent bg-accent-wash mb-3 flex shrink-0 flex-col gap-3 rounded-md border px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                data-slot="intake-ready-cta"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-ink text-sm font-medium">Scope ready</p>
                  <p className="text-graphite text-xs text-pretty">
                    Generate your Draft Path now, or keep chatting below to refine details.
                  </p>
                </div>
                <Button
                  busy={isGeneratingCurrentIntake}
                  className="shrink-0"
                  disabled={isBusy}
                  onClick={handleGenerateNow}
                  type="button"
                  variant="go"
                >
                  Generate Draft Path
                </Button>
              </div>
            ) : null}

            {!isReadOnly ? (
              <div className="border-rule shrink-0 border-t pt-3">
                <IntakeChatComposer
                  disabled={isBusy}
                  id={replyInputId}
                  isSending={isStreaming}
                  onChange={setReplyInput}
                  onSubmit={handleSendReply}
                  placeholder="Share your background, goal, or weekly pace…"
                  value={replyInput}
                />
              </div>
            ) : null}
          </section>
        </main>

        {/* Bottom-anchored scrollable 240px right rail at wide:; below 1120px opens via "Brief & actions" Radix Sheet */}
        <aside
          aria-label="Intake summary"
          className="wide:flex wide:flex-col wide:min-h-0 wide:w-[var(--ledger)] wide:flex-none wide:overflow-y-auto wide:overscroll-contain hidden"
          data-slot="clarify-rail"
        >
          <div className="mt-auto">
            <ClarifyRailContent
              brief={intake.brief}
              canPromoteGenerate={canPromoteGenerate}
              isActionBusy={isActionBusy}
              isBusy={isBusy}
              isDiscardingCurrentIntake={discardingId === intake.id}
              isGeneratingCurrentIntake={isGeneratingCurrentIntake}
              isReadOnly={isReadOnly}
              isReadyToGenerate={isReadyToGenerate}
              messageCount={messages.length}
              onDiscardDraft={() => {
                void handleDiscardDraft(intake.id, true);
              }}
              onGenerateNow={() => {
                void handleGenerateNow();
              }}
              onNavigateAllDrafts={navigateToAllDrafts}
              onStartNewIntake={startNewIntakeFromReadonly}
            />
          </div>
        </aside>

        <Dialog onOpenChange={setIsClarifySheetOpen} open={isClarifySheetOpen}>
          <DialogContent
            className="gap-0 overflow-hidden p-0 md:p-0"
            closeLabel="Close brief and actions"
            variant="sheet"
          >
            <div className="flex h-full min-h-0 flex-col">
              <DialogHeader className="border-rule shrink-0 border-b px-5 pt-5 pb-4 md:px-6 md:pt-6">
                <DialogTitle>Brief &amp; actions</DialogTitle>
                <DialogDescription>
                  Review your Intake Brief, message count, and draft actions.
                </DialogDescription>
              </DialogHeader>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-6">
                <ClarifyRailContent
                  brief={intake.brief}
                  canPromoteGenerate={canPromoteGenerate}
                  isActionBusy={isActionBusy}
                  isBusy={isBusy}
                  isDiscardingCurrentIntake={discardingId === intake.id}
                  isGeneratingCurrentIntake={isGeneratingCurrentIntake}
                  isReadOnly={isReadOnly}
                  isReadyToGenerate={isReadyToGenerate}
                  messageCount={messages.length}
                  onDiscardDraft={() => {
                    setIsClarifySheetOpen(false);
                    void handleDiscardDraft(intake.id, true);
                  }}
                  onGenerateNow={() => {
                    setIsClarifySheetOpen(false);
                    void handleGenerateNow();
                  }}
                  onNavigateAllDrafts={navigateToAllDrafts}
                  onStartNewIntake={startNewIntakeFromReadonly}
                />
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // Stage 3: Prominent Draft Path Review + Refine with chat slide-over Sheet
  const isBranchingDraft = hasBranchingTopology(draftPath.chapters);

  return (
    <main className={isBranchingDraft ? "min-w-0 flex-1" : "max-w-[720px] min-w-0 flex-1"}>
      <IntakeStepper stage={3} />
      <header className="border-rule flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-3">
            <Button
              className="h-auto px-0 text-xs md:h-auto md:text-xs"
              disabled={isBusy}
              onClick={() => {
                void navigate({ to: "/new", search: {} });
              }}
              type="button"
              variant="text"
            >
              All drafts
            </Button>
          </div>
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            {intake.topic ? `Intake: ${intake.topic}` : "Review Draft Path"}
          </h1>
          <p className="text-graphite mt-1 text-sm text-pretty">
            Review Chapters, Steps, and verified Resources below. Refine with chat anytime or start
            your Path when ready.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {isReadOnly ? (
            <>
              <Button
                onClick={() => {
                  setIsRefineChatOpen(true);
                }}
                type="button"
                variant="line"
              >
                <ChatBubbleIcon className="size-3.5 shrink-0" />
                <span>View conversation</span>
                <span className="text-pencil font-mono text-xs tabular-nums">
                  {messages.length}
                </span>
              </Button>
              <Button
                onClick={() => {
                  void navigate({ to: "/new", search: {}, replace: true });
                }}
                type="button"
                variant="line"
              >
                Start a new Intake
              </Button>
            </>
          ) : (
            <Button
              busy={discardingId === intake.id}
              className="hover:text-alarm"
              disabled={isActionBusy}
              onClick={() => {
                void handleDiscardDraft(intake.id, true);
              }}
              type="button"
              variant="text"
            >
              Discard draft
            </Button>
          )}
        </div>
      </header>

      {isReadOnly ? (
        <div
          className="border-rule bg-paper-2 text-graphite mt-4 rounded-md border px-3.5 py-3 text-sm"
          role="status"
        >
          This Intake is <span className="text-ink font-medium">{intake.status}</span> and
          read-only.
        </div>
      ) : null}

      {isUpdatingDraft && !isReadOnly && !isRefineChatOpen ? (
        <DraftPathRefiningBanner
          attempts={intake.generationAttempts}
          chaptersCompleted={intake.generationChaptersCompleted}
          chaptersTotal={intake.generationChaptersTotal}
          className="mt-4"
          generationProgress={intake.generationProgress}
          generationStage={intake.generationStage}
          startedAt={intake.generationStartedAt}
        />
      ) : null}

      {intake.generationStatus === "failed" && !isReadOnly && !isRefineChatOpen ? (
        <DraftGenerationFailedBanner
          className="mt-4"
          disabled={isBusy}
          isRetrying={isGeneratingCurrentIntake}
          message={intake.generationError || "Could not regenerate your Draft Path. Please retry."}
          onRetry={handleGenerateNow}
          retryVariant="line"
          title="Draft Path regeneration failed"
        />
      ) : null}

      {errorMessage && !isRefineChatOpen ? (
        <div
          className="border-alarm bg-alarm-wash text-alarm mt-4 rounded-md border px-3.5 py-3 text-sm"
          role="alert"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="mt-6">
        <DraftPathPreview
          diff={draftDiff}
          diffRegionRef={draftDiffRegionRef}
          draftPath={draftPath}
          isBusy={isBusy}
          isGenerating={false}
          onDismissDiff={() => {
            setDraftDiff(null);
            setHasPendingSheetDiff(false);
          }}
          onRefineChapter={isReadOnly ? undefined : handleRefineChapter}
          onSelectChapterKey={setSelectedChapterKey}
          selectedChapterKey={selectedChapterKey}
          verificationSummary={verificationSummary}
        />
      </div>

      {!isReadOnly ? (
        <section
          aria-label="Intake actions"
          className="border-rule bg-paper sticky bottom-[var(--tabbar)] z-10 -mx-4 mt-8 border-t px-4 py-3 md:bottom-0 md:mx-0 md:px-0"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-graphite text-xs">
              Draft Path ready:{" "}
              <span className="text-ink font-mono font-medium tabular-nums">
                {draftPath.chapters.length}
              </span>{" "}
              {draftPath.chapters.length === 1 ? "Chapter" : "Chapters"},{" "}
              <span className="text-ink font-mono font-medium tabular-nums">{draftStepCount}</span>{" "}
              {draftStepCount === 1 ? "Step" : "Steps"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="flex-1 sm:flex-none"
                disabled={isBusy}
                onClick={() => {
                  setIsRefineChatOpen(true);
                }}
                type="button"
                variant="line"
              >
                Refine with chat
              </Button>
              <Button
                busy={isGeneratingCurrentIntake}
                className="flex-1 sm:flex-none"
                disabled={isBusy}
                onClick={handleGenerateNow}
                type="button"
                variant="line"
              >
                {isGeneratingCurrentIntake ? (
                  <>
                    <IntakeSpinner className="text-current" size="sm" />
                    <span>Regenerating…</span>
                  </>
                ) : (
                  "Regenerate"
                )}
              </Button>
              <Button
                busy={isStartingCurrentPath}
                className="flex-1 sm:flex-none"
                disabled={isBusy}
                onClick={handleStartPath}
                type="button"
                variant="go"
              >
                {isStartingCurrentPath ? (
                  <>
                    <IntakeSpinner className="text-current" size="sm" />
                    <span>Starting Path…</span>
                  </>
                ) : (
                  "Start Path"
                )}
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Refine with chat slide-over Sheet */}
      <Dialog
        onOpenChange={(open) => {
          setIsRefineChatOpen(open);
          if (!open) {
            setHasPendingSheetDiff(false);
          }
        }}
        open={isRefineChatOpen}
      >
        <DialogContent
          className="gap-0 overflow-hidden p-0 md:p-0"
          closeLabel="Close refinement chat"
          onOpenAutoFocus={(event) => {
            if (shouldFocusRefineComposerRef.current) {
              event.preventDefault();
              shouldFocusRefineComposerRef.current = false;
              const el = refineComposerRef.current;
              if (el) {
                el.focus();
                const len = el.value.length;
                el.setSelectionRange(len, len);
              }
            }
          }}
          variant="sheet"
        >
          <div className="flex h-full min-h-0 flex-col">
            <DialogHeader className="border-rule shrink-0 border-b px-5 pt-5 pb-4 md:px-6 md:pt-6">
              <DialogTitle>{isReadOnly ? "Intake conversation" : "Refine Draft Path"}</DialogTitle>
              <DialogDescription>
                {isReadOnly
                  ? "Read-only transcript of your Intake conversation."
                  : "Ask questions about Chapters, Steps, or Resources, or ask Kora to revise your Draft Path."}
              </DialogDescription>
            </DialogHeader>

            {intake.generationStatus === "failed" && !isReadOnly ? (
              <DraftGenerationFailedBanner
                className="mx-5 mt-3 md:mx-6"
                disabled={isBusy}
                isRetrying={isGeneratingCurrentIntake}
                message={
                  intake.generationError || "Could not regenerate your Draft Path. Please retry."
                }
                onRetry={handleGenerateNow}
                retryVariant="line"
                title="Draft Path regeneration failed"
              />
            ) : null}

            {errorMessage ? (
              <div
                className="border-alarm bg-alarm-wash text-alarm mx-5 mt-3 shrink-0 rounded-md border px-3.5 py-2.5 text-sm md:mx-6"
                role="alert"
              >
                {errorMessage}
              </div>
            ) : null}

            {isUpdatingDraft ? (
              <DraftPathRefiningBanner
                attempts={intake.generationAttempts}
                chaptersCompleted={intake.generationChaptersCompleted}
                chaptersTotal={intake.generationChaptersTotal}
                className="mx-5 mt-3 shrink-0 md:mx-6"
                compact
                generationProgress={intake.generationProgress}
                generationStage={intake.generationStage}
                startedAt={intake.generationStartedAt}
              />
            ) : null}

            {hasPendingSheetDiff && !isUpdatingDraft && !isReadOnly ? (
              <div
                className="border-rule bg-accent-wash mx-5 mt-3 flex shrink-0 items-center justify-between gap-3 rounded-md border px-3.5 py-2 text-xs md:mx-6"
                role="status"
              >
                <span className="text-ink font-medium">Draft Path updated</span>
                <Button
                  className="h-7 shrink-0 px-2 text-xs md:h-7 md:text-xs"
                  onClick={() => {
                    setIsRefineChatOpen(false);
                    setHasPendingSheetDiff(false);
                    draftDiffRegionRef.current?.scrollIntoView?.({
                      behavior: "smooth",
                      block: "nearest",
                    });
                  }}
                  type="button"
                  variant="line"
                >
                  View changes
                </Button>
              </div>
            ) : null}

            <section
              aria-label="Intake conversation"
              className="flex min-h-0 flex-1 flex-col px-5 md:px-6"
            >
              <IntakeMessageList
                className="py-4 pr-1"
                isStreaming={isStreaming}
                messages={messages}
                streamingReply={streamingReply}
              />
            </section>

            {!isReadOnly ? (
              <div className="border-rule shrink-0 space-y-3 border-t px-5 py-4 md:px-6">
                <div className="space-y-1.5">
                  <p className="text-graphite text-xs">Quick revisions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(isBranchingDraft
                      ? BRANCHING_QUICK_REVISION_CHIPS
                      : LINEAR_QUICK_REVISION_CHIPS
                    ).map((chip) => (
                      <button
                        className="border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[36px]"
                        disabled={isBusy}
                        key={chip.label}
                        onClick={() => {
                          void handleQuickRevision(chip);
                        }}
                        type="button"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>

                <IntakeChatComposer
                  disabled={isBusy}
                  id={replyInputId}
                  inputRef={refineComposerRef}
                  isSending={isStreaming}
                  onChange={setReplyInput}
                  onSubmit={handleSendReply}
                  placeholder="Ask a question or request a revision—e.g. “Add a parallel Branch” or “Add a hands-on project”…"
                  value={replyInput}
                />
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}

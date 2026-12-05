import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import * as React from "react";
import {
  type DraftPathData,
  type IntakeData,
  type IntakeMessageData,
  type StreamIntakeMessageError,
  streamIntakeMessage,
  type UrlVerificationSummaryData,
  useActiveIntakes,
  useCreateIntake,
  useDiscardIntake,
  useGenerateDraftPath,
  useIntake,
  useStartPathFromIntake,
} from "@/features/intakes/api/intakes";
import {
  composeContextReply,
  EMPTY_CONTEXT_SELECTION,
  EXPERIENCE_OPTIONS,
  FOCUS_OPTIONS,
  type IntakeContextSelection,
  PACE_OPTIONS,
  QUICK_REVISION_PROMPTS,
  STARTER_TOPICS,
} from "@/features/intakes/model/intake-presets";
import { DraftPathPreview } from "@/features/intakes/ui/draft-path-preview";
import { IntakeStepper } from "@/features/intakes/ui/intake-stepper";
import { decodeApiError } from "@/shared/api/contracts";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1IntakesIntakeIdQueryKey,
  getGetApiV1IntakesQueryKey,
} from "@/shared/api/generated/endpoints";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { SkeletonBar, SkeletonRegion, useDelayedPending } from "@/shared/ui/skeleton";

type MobileTab = "chat" | "draft";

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
  const [intake, setIntake] = React.useState<IntakeData | null>(null);
  const intakeRef = React.useRef<IntakeData | null>(null);
  intakeRef.current = intake;
  const isWaitingForIntake = Boolean(intakeId && intake?.id !== intakeId);
  const loadedIntakeQuery = useIntake(intakeId, {
    enabled: isWaitingForIntake,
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
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [discardingId, setDiscardingId] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [mobileTab, setMobileTab] = React.useState<MobileTab>("chat");

  const topicInputId = React.useId();
  const replyInputId = React.useId();
  const abortRef = React.useRef<AbortController | null>(null);
  const isStreamingRef = React.useRef(false);

  React.useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Reset local workspace state when returning to /new or switching directly to another ?intakeId=
  React.useEffect(() => {
    if (!intakeId || (intakeRef.current && intakeRef.current.id !== intakeId)) {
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
      setMobileTab("chat");
    }
  }, [intakeId]);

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
    intakeRef.current = fetched;
    setIntake(fetched);
    setMessages(fetched.messages);
    setDraftPath(fetched.draftPath);
  }, [intakeId, loadedIntakeQuery.data]);

  const isBusy =
    isStreaming || generateDraft.isPending || discardIntake.isPending || startPath.isPending;

  async function streamLearnerMessage(
    targetIntakeId: string,
    trimmed: string,
    options: { baseMessageCount: number; restoreReplyOnFailure: boolean },
  ) {
    setErrorMessage(null);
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
        signal: controller.signal,
        onChunk: (delta) => {
          if (controller.signal.aborted) return;
          setStreamingReply((prev) => (prev ?? "") + delta);
        },
        onDraft: (nextDraft, summary) => {
          if (controller.signal.aborted) return;
          setDraftPath(nextDraft);
          setVerificationSummary(summary ?? null);
        },
        onDone: ({ intake: updatedIntake, verificationSummary: summary }) => {
          if (controller.signal.aborted) return;
          completed = true;
          intakeRef.current = updatedIntake;
          setIntake(updatedIntake);
          setMessages(updatedIntake.messages);
          setDraftPath(updatedIntake.draftPath);
          if (summary) {
            setVerificationSummary(summary);
          }
          queryClient.setQueryData(
            getGetApiV1IntakesIntakeIdQueryKey(updatedIntake.id),
            updatedIntake,
          );
          void queryClient.invalidateQueries({
            queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
          });
        },
        onStreamError: (streamErr) => {
          if (controller.signal.aborted) return;
          streamErrored = true;
          setErrorMessage(streamErr.message);
        },
      });
      if (!controller.signal.aborted && streamErrored && !completed) {
        setMessages((prev) => prev.filter((msg) => msg.id !== optimisticUserMessage.id));
        if (options.restoreReplyOnFailure) {
          setReplyInput(trimmed);
        }
      }
      void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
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
    setErrorMessage(null);
    const contextReply = composeContextReply(contextSelection);

    try {
      const created = await createIntake.mutateAsync(topicInput.trim());
      setTopicInput("");
      setContextSelection(EMPTY_CONTEXT_SELECTION);
      intakeRef.current = created;
      setIntake(created);
      setMessages(created.messages);
      setDraftPath(created.draftPath);
      setVerificationSummary(null);
      setMobileTab("chat");
      if (contextReply) {
        isStreamingRef.current = true;
      }
      await navigate({
        to: "/new",
        search: { intakeId: created.id },
        replace: true,
      });
      if (contextReply) {
        await streamLearnerMessage(created.id, contextReply, {
          baseMessageCount: created.messages.length,
          restoreReplyOnFailure: true,
        });
      }
    } catch (err) {
      isStreamingRef.current = false;
      setErrorMessage(formatErrorMessage(err, "Could not start Intake. Please try again."));
    }
  }

  async function handleResumeDraft(targetIntakeId: string) {
    setErrorMessage(null);
    setVerificationSummary(null);
    setMobileTab("chat");
    await navigate({
      to: "/new",
      search: { intakeId: targetIntakeId },
    });
  }

  async function handleDiscardDraft(targetIntakeId: string, returnToList: boolean) {
    if (isBusy) {
      return;
    }
    setErrorMessage(null);
    setDiscardingId(targetIntakeId);

    try {
      await discardIntake.mutateAsync(targetIntakeId);
      if (returnToList) {
        await navigate({
          to: "/new",
          search: {},
          replace: true,
        });
      }
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, "Could not discard this draft. Please try again."));
    } finally {
      setDiscardingId(null);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (intake?.status !== "in_progress" || isBusy) {
      return;
    }

    const trimmed = replyInput.trim();
    if (!trimmed) {
      return;
    }

    setReplyInput("");
    await streamLearnerMessage(intake.id, trimmed, {
      baseMessageCount: messages.length,
      restoreReplyOnFailure: true,
    });
  }

  async function handleQuickRevision(prompt: string) {
    if (intake?.status !== "in_progress" || !draftPath || isBusy) {
      return;
    }
    await streamLearnerMessage(intake.id, prompt, {
      baseMessageCount: messages.length,
      restoreReplyOnFailure: true,
    });
  }

  async function handleGenerateNow() {
    if (intake?.status !== "in_progress" || isBusy) {
      return;
    }
    setErrorMessage(null);

    try {
      const result = await generateDraft.mutateAsync({ intakeId: intake.id });
      setIntake(result.intake);
      setMessages(result.intake.messages);
      setDraftPath(result.draftPath);
      setVerificationSummary(result.verificationSummary);
      setMobileTab("draft");
    } catch (err) {
      setErrorMessage(
        formatErrorMessage(err, "Could not generate a Draft Path. Please try again."),
      );
    }
  }

  async function handleStartPath() {
    if (intake?.status !== "in_progress" || !draftPath || isBusy) {
      return;
    }
    setErrorMessage(null);

    try {
      const started = await startPath.mutateAsync(intake.id);
      await navigate({
        to: "/paths/$pathId",
        params: { pathId: started.pathId },
      });
    } catch (err) {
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
      return <main className="min-w-0 flex-1" />;
    }

    return (
      <main className="min-w-0 flex-1">
        <SkeletonRegion label="Loading Intake">
          <div className="mb-5 flex items-center gap-3">
            <SkeletonBar className="h-3 w-20" />
            <SkeletonBar className="h-px w-5" />
            <SkeletonBar className="h-3 w-14" />
            <SkeletonBar className="h-px w-5" />
            <SkeletonBar className="h-3 w-28" />
          </div>
          <div className="border-rule space-y-2.5 border-b pb-5">
            <SkeletonBar className="h-3 w-16" />
            <SkeletonBar className="h-7 w-[48%]" />
            <SkeletonBar className="h-3.5 w-[68%]" />
          </div>
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-10">
            <div className="space-y-4">
              <div className="border-rule space-y-2 border-b pb-4">
                <SkeletonBar className="h-3 w-10" />
                <SkeletonBar className="h-4 w-[88%]" />
                <SkeletonBar className="h-4 w-[64%]" />
              </div>
              <div className="border-rule space-y-2 border-b pb-4">
                <SkeletonBar className="h-3 w-8" />
                <SkeletonBar className="h-4 w-[76%]" />
              </div>
              <SkeletonBar className="h-[84px] w-full rounded-md" />
            </div>
            <div className="border-rule space-y-4 border-t pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
              <SkeletonBar className="h-5 w-[44%]" />
              <SkeletonBar className="h-3.5 w-[80%]" />
              <div className="border-rule grid grid-cols-3 gap-4 border-y py-3">
                <SkeletonBar className="h-7 w-12" />
                <SkeletonBar className="h-7 w-12" />
                <SkeletonBar className="h-7 w-16" />
              </div>
              <SkeletonBar className="h-10 w-full" />
              <SkeletonBar className="h-10 w-full" />
            </div>
          </div>
        </SkeletonRegion>
      </main>
    );
  }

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
            Describe any topic you want to master. Kora asks a few focused clarifying questions,
            builds a Search-grounded Draft Path with verified Resources, and lets you inspect and
            refine the full plan before starting.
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
              placeholder="e.g. PostgreSQL query tuning, Rust async internals, Kubernetes security…"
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
                Select any to tailor Kora’s first follow-up, or skip straight to Intake.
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
                          "min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[34px]",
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
                          "min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[34px]",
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
                          "min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[34px]",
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
              Start Intake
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
                        <span>{item.hasDraftPath ? "Draft Path ready" : "Clarifying goals"}</span>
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
  const isUpdatingDraft = generateDraft.isPending || (isStreaming && draftPath !== null);

  const currentStage = draftPath ? 3 : 2;

  return (
    <main className="min-w-0 flex-1">
      <IntakeStepper stage={currentStage} />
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
            {intake.topic ? `Intake: ${intake.topic}` : "New Path Intake"}
          </h1>
          <p className="text-graphite mt-1 text-sm text-pretty">
            {draftPath
              ? "Review your Draft Path, ask for revisions in chat, or confirm Start Path when ready."
              : "Share your background, goal, time budget, and preferred resources—or generate a Draft Path right away."}
          </p>
        </div>

        {isReadOnly ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => {
                void navigate({ to: "/new", search: {}, replace: true });
              }}
              type="button"
              variant="line"
            >
              Start a new Intake
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              busy={discardingId === intake.id}
              className="hover:text-alarm"
              disabled={isBusy}
              onClick={() => {
                void handleDiscardDraft(intake.id, true);
              }}
              type="button"
              variant="text"
            >
              Discard draft
            </Button>
          </div>
        )}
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

      {errorMessage ? (
        <div
          className="border-alarm bg-alarm-wash text-alarm mt-4 rounded-md border px-3.5 py-3 text-sm"
          role="alert"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* Mobile split-view tabs */}
      <div className="border-rule mt-4 flex border-b lg:hidden" role="tablist">
        <button
          aria-selected={mobileTab === "chat"}
          className={cn(
            "min-h-[var(--hit)] flex-1 cursor-pointer border-b-2 px-3 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
            mobileTab === "chat"
              ? "border-accent text-ink"
              : "text-graphite hover:text-ink border-transparent",
          )}
          onClick={() => {
            setMobileTab("chat");
          }}
          role="tab"
          type="button"
        >
          Chat
        </button>
        <button
          aria-selected={mobileTab === "draft"}
          className={cn(
            "min-h-[var(--hit)] flex-1 cursor-pointer border-b-2 px-3 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none",
            mobileTab === "draft"
              ? "border-accent text-ink"
              : "text-graphite hover:text-ink border-transparent",
          )}
          onClick={() => {
            setMobileTab("draft");
          }}
          role="tab"
          type="button"
        >
          Draft Path
          {draftStepCount > 0 ? (
            <span className="text-pencil ml-1.5 font-mono text-xs tabular-nums">
              {draftStepCount}
            </span>
          ) : null}
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-10">
        {/* Chat column */}
        <section
          aria-label="Intake conversation"
          className={cn("flex min-w-0 flex-col", mobileTab !== "chat" && "hidden lg:flex")}
        >
          <ol
            aria-live="polite"
            className="border-rule divide-y divide-[var(--rule)] border-b pb-2"
          >
            {messages.map((msg) => (
              <li className="py-3.5" key={msg.id}>
                <div
                  className={cn(
                    "text-xs font-medium",
                    msg.role === "assistant" ? "text-accent" : "text-pencil",
                  )}
                >
                  {msg.role === "assistant" ? "Kora" : "You"}
                </div>
                <p className="text-ink mt-1 text-base text-pretty whitespace-pre-wrap">
                  {msg.content}
                </p>
              </li>
            ))}

            {isStreaming ? (
              <li className="py-3.5">
                <div className="text-accent text-xs font-medium">Kora</div>
                <p className="text-ink mt-1 text-base text-pretty whitespace-pre-wrap">
                  {streamingReply || "Thinking…"}
                </p>
              </li>
            ) : null}
          </ol>

          {!isReadOnly ? (
            <form className="mt-4 space-y-3" onSubmit={handleSendReply}>
              {draftPath ? (
                <div className="space-y-1.5">
                  <p className="text-graphite text-xs">Quick revisions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_REVISION_PROMPTS.map((prompt) => (
                      <button
                        className="border-rule bg-paper text-graphite hover:border-rule-strong hover:bg-paper-2 hover:text-ink min-h-[var(--hit)] cursor-pointer rounded-md border px-2.5 text-xs transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 md:min-h-[34px]"
                        disabled={isBusy}
                        key={prompt}
                        onClick={() => {
                          void handleQuickRevision(prompt);
                        }}
                        type="button"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={replyInputId}>
                  Your reply
                </label>
                <textarea
                  autoComplete="off"
                  className="border-rule-strong bg-paper text-ink placeholder:text-pencil min-h-[84px] w-full resize-y rounded-md border px-3 py-2.5 text-[16px] leading-[22px] transition-colors duration-[var(--t-press)] ease-out disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
                  disabled={isBusy}
                  id={replyInputId}
                  maxLength={4000}
                  name="reply"
                  onChange={(e) => {
                    setReplyInput(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={
                    draftPath
                      ? "Ask to revise the Draft Path—e.g. “Drop Chapter 1” or “Add a hands-on project to Chapter 2”…"
                      : "Share your experience level, target goal, or weekly time budget…"
                  }
                  rows={3}
                  value={replyInput}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-pencil text-xs">
                  Press Enter to send, Shift+Enter for a newline.
                </p>
                <Button
                  busy={isStreaming}
                  disabled={isBusy || replyInput.trim().length === 0}
                  type="submit"
                  variant="line"
                >
                  Send
                </Button>
              </div>
            </form>
          ) : null}
        </section>

        {/* Live Draft Path ledger preview column */}
        <div
          className={cn(
            "min-w-0 lg:border-l lg:border-[var(--rule)] lg:pl-8",
            mobileTab !== "draft" && "hidden lg:block",
          )}
        >
          <DraftPathPreview
            draftPath={draftPath}
            isGenerating={isUpdatingDraft}
            verificationSummary={verificationSummary}
          />
        </div>
      </div>

      {!isReadOnly ? (
        <section
          aria-label="Intake actions"
          className="border-rule bg-paper sticky bottom-[var(--tabbar)] z-10 -mx-4 mt-8 border-t px-4 py-3 md:bottom-0 md:mx-0 md:px-0"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-graphite text-xs">
              {draftPath ? (
                <>
                  Draft Path ready:{" "}
                  <span className="text-ink font-mono font-medium tabular-nums">
                    {draftPath.chapters.length}
                  </span>{" "}
                  {draftPath.chapters.length === 1 ? "Chapter" : "Chapters"},{" "}
                  <span className="text-ink font-mono font-medium tabular-nums">
                    {draftStepCount}
                  </span>{" "}
                  {draftStepCount === 1 ? "Step" : "Steps"}
                </>
              ) : (
                "Generate a Draft Path whenever you’re ready."
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                busy={generateDraft.isPending}
                className="flex-1 sm:flex-none"
                disabled={isBusy}
                onClick={handleGenerateNow}
                type="button"
                variant="line"
              >
                {draftPath ? "Regenerate draft" : "Generate now"}
              </Button>
              <Button
                busy={startPath.isPending}
                className="flex-1 sm:flex-none"
                disabled={!draftPath || isBusy}
                onClick={handleStartPath}
                type="button"
                variant="go"
              >
                Start Path
              </Button>
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  applyStepTutorTurnToCache,
  streamStepTutorMessage,
  useResetStepTutor,
  useStepTutorMessages,
} from "@/features/progress/api/step-tutor";
import {
  canResetTutorThread,
  canSendTutorTurn,
  createInitialStepTutorSseState,
  type StepTutorSseEvent,
  type StepTutorSseState,
  transitionStepTutorSse,
} from "@/features/progress/model/step-tutor-sse.machine";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Spinner, ThinkingDots } from "@/shared/ui/loader";
import { MarkdownContent } from "@/shared/ui/markdown-content";

const QUIZ_STARTER_PROMPTS = [
  "Explain the core mental model",
  "Walk me through a concrete example",
  "Quiz me with a quick check",
] as const;

const MANUAL_STARTER_PROMPTS = [
  "Break down the deliverable steps",
  "Help me debug my approach",
  "Review my verification checklist",
] as const;

const MAX_COMPOSER_HEIGHT_PX = 140;

export interface TutorPendingPrompt {
  id: number;
  text: string;
}

export interface TutorResetControlState {
  canReset: boolean;
  isResetting: boolean;
  reset: () => void;
}

export interface StepTutorPanelProps {
  pathId: string;
  stepId: string;
  stepTitle: string;
  completionMode: StepView["completionMode"];
  isLocked: boolean;
  hasStudyGuide: boolean;
  onAppendToNotes: (markdown: string) => void;
  pendingPrompt?: TutorPendingPrompt | null;
  onPendingPromptConsumed?: () => void;
  onResetStateChange?: (state: TutorResetControlState) => void;
  showMobileReset?: boolean;
}

export function StepTutorPanel(props: StepTutorPanelProps) {
  return <StepTutorPanelInner key={props.stepId} {...props} />;
}

function StepTutorPanelInner({
  pathId,
  stepId,
  stepTitle,
  completionMode,
  isLocked,
  hasStudyGuide,
  onAppendToNotes,
  pendingPrompt = null,
  onPendingPromptConsumed,
  onResetStateChange,
  showMobileReset = true,
}: StepTutorPanelProps) {
  const queryClient = useQueryClient();
  const { data, isPending, isError, refetch } = useStepTutorMessages(pathId, stepId);
  const resetMutation = useResetStepTutor(pathId, stepId);

  const [draft, setDraft] = React.useState("");
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [streamingUserText, setStreamingUserText] = React.useState<string | null>(null);
  const [streamingAssistantText, setStreamingAssistantText] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [appendedMessageId, setAppendedMessageId] = React.useState<string | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);
  const appendTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledPromptIdRef = React.useRef<number | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const draftRef = React.useRef(draft);
  draftRef.current = draft;

  const isStreamingRef = React.useRef(isStreaming);
  isStreamingRef.current = isStreaming;
  const tutorMachineRef = React.useRef<StepTutorSseState>(createInitialStepTutorSseState());

  const dispatchTutorMachine = React.useCallback((event: StepTutorSseEvent) => {
    const result = transitionStepTutorSse(tutorMachineRef.current, event);
    tutorMachineRef.current = result.state;
    return result;
  }, []);

  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = "auto";
    if (draft.length > 0 && el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT_PX)}px`;
    }
  }, [draft]);

  React.useEffect(() => {
    tutorMachineRef.current = { ...tutorMachineRef.current, mounted: true };
    return () => {
      dispatchTutorMachine({ type: "unmountTutor" });
      abortRef.current?.abort();
      abortRef.current = null;
      if (appendTimerRef.current) {
        clearTimeout(appendTimerRef.current);
        appendTimerRef.current = null;
      }
    };
  }, [dispatchTutorMachine]);

  const messages = data?.messages ?? [];
  const machineSnapshot: StepTutorSseState = {
    ...tutorMachineRef.current,
    thread: messages.length > 0 ? "populated" : "empty",
    draft: draft.trim().length > 0 ? "typed" : "empty",
    turn: resetMutation.isPending
      ? "resetting"
      : isStreaming
        ? "streaming"
        : tutorMachineRef.current.turn === "error"
          ? "error"
          : "idle",
  };
  const canSend = canSendTutorTurn(machineSnapshot, isLocked);
  const canReset = canResetTutorThread(machineSnapshot, isLocked);

  const { mutateAsync: resetMutateAsync, isPending: isResetPending } = resetMutation;

  const handleReset = React.useCallback(() => {
    if (!canReset || isResetPending) {
      return;
    }
    tutorMachineRef.current = {
      ...tutorMachineRef.current,
      thread: messages.length > 0 ? "populated" : "empty",
    };
    dispatchTutorMachine({ type: "startReset" });
    setErrorMessage(null);
    void resetMutateAsync()
      .then(() => {
        dispatchTutorMachine({ type: "resetDone" });
      })
      .catch((err: unknown) => {
        dispatchTutorMachine({ type: "resetFailed" });
        const msg =
          err && typeof err === "object" && "message" in err && typeof err.message === "string"
            ? err.message
            : "Could not reset Tutor thread. Please try again.";
        setErrorMessage(msg);
      });
  }, [canReset, dispatchTutorMachine, isResetPending, messages.length, resetMutateAsync]);

  React.useEffect(() => {
    onResetStateChange?.({
      canReset,
      isResetting: isResetPending,
      reset: handleReset,
    });
  }, [canReset, handleReset, isResetPending, onResetStateChange]);

  const sendMessage = React.useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isLocked || isStreamingRef.current) {
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      dispatchTutorMachine({ type: "typeDraft" });
      dispatchTutorMachine({ type: "sendTurn" });
      setIsStreaming(true);
      isStreamingRef.current = true;
      setStreamingUserText(trimmed);
      setStreamingAssistantText("");
      setErrorMessage(null);
      if (draftRef.current.trim() === trimmed) {
        setDraft("");
      }

      let accumulated = "";
      let sawError = false;

      try {
        await streamStepTutorMessage(pathId, stepId, trimmed, {
          signal: controller.signal,
          onChunk: (delta) => {
            accumulated += delta;
            setStreamingAssistantText(accumulated);
          },
          onDone: (payload) => {
            applyStepTutorTurnToCache(queryClient, pathId, stepId, payload);
            dispatchTutorMachine({ type: "turnDone" });
            setStreamingUserText(null);
            setStreamingAssistantText("");
            setIsStreaming(false);
            isStreamingRef.current = false;
          },
          onStreamError: (err) => {
            sawError = true;
            dispatchTutorMachine({ type: "turnFailRestoreDraft" });
            setStreamingUserText(null);
            setStreamingAssistantText("");
            setErrorMessage(err.message);
            if (!draftRef.current.trim()) {
              setDraft(trimmed);
            }
            setIsStreaming(false);
            isStreamingRef.current = false;
          },
        });
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }
        sawError = true;
        dispatchTutorMachine({ type: "turnFailRestoreDraft" });
        const msg =
          err && typeof err === "object" && "message" in err && typeof err.message === "string"
            ? err.message
            : "Tutor reply failed. Please try again.";
        setStreamingUserText(null);
        setStreamingAssistantText("");
        setErrorMessage(msg);
        if (!draftRef.current.trim()) {
          setDraft(trimmed);
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (!controller.signal.aborted && !sawError) {
          dispatchTutorMachine({ type: "turnDone" });
          setStreamingUserText(null);
          setStreamingAssistantText("");
          setIsStreaming(false);
          isStreamingRef.current = false;
        }
      }
    },
    [dispatchTutorMachine, isLocked, pathId, queryClient, stepId],
  );

  React.useEffect(() => {
    if (!pendingPrompt || pendingPrompt.id === lastHandledPromptIdRef.current) {
      return;
    }
    lastHandledPromptIdRef.current = pendingPrompt.id;
    onPendingPromptConsumed?.();

    if (isLocked) {
      return;
    }
    if (isStreamingRef.current) {
      dispatchTutorMachine({ type: "receiveStudyGuidePrompt" });
      setDraft(pendingPrompt.text);
      return;
    }
    void sendMessage(pendingPrompt.text);
  }, [dispatchTutorMachine, isLocked, onPendingPromptConsumed, pendingPrompt, sendMessage]);

  const handleAppend = (messageId: string, content: string) => {
    onAppendToNotes(content);
    setAppendedMessageId(messageId);
    if (appendTimerRef.current) {
      clearTimeout(appendTimerRef.current);
    }
    appendTimerRef.current = setTimeout(() => {
      setAppendedMessageId((current) => (current === messageId ? null : current));
    }, 2000);
  };

  const starterPrompts =
    completionMode === "manual" ? MANUAL_STARTER_PROMPTS : QUIZ_STARTER_PROMPTS;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="wide:hidden mb-3 flex shrink-0 items-center justify-between gap-2">
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Tutor</h2>
        {showMobileReset && canReset ? (
          <Button
            busy={isResetPending}
            className="h-8 px-2.5 text-xs"
            disabled={isResetPending}
            onClick={handleReset}
            type="button"
            variant="line"
          >
            Reset
          </Button>
        ) : null}
      </div>

      {isError ? (
        <div className="border-rule bg-paper-2 rounded-md border p-4 text-sm">
          <p className="text-alarm" role="alert">
            Couldn’t load the Tutor thread.
          </p>
          <Button
            className="mt-2"
            onClick={() => {
              void refetch();
            }}
            type="button"
            variant="line"
          >
            Reload
          </Button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-3">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
            {isLocked ? (
              <p className="text-graphite text-sm text-pretty">
                Complete earlier Steps in sequence to unlock the Tutor for “{stepTitle}”.
              </p>
            ) : !isPending && messages.length === 0 && !isStreaming ? (
              <div className="space-y-3 py-1">
                <p className="text-graphite text-sm text-pretty">
                  {hasStudyGuide
                    ? "Ask about concepts in your Study Guide, worked examples, or Notes."
                    : "Ask about any concept in this Step, or test your mental model."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {starterPrompts.map((chip) => (
                    <button
                      className="border-rule bg-paper-2 text-ink hover:border-rule-strong hover:bg-paper cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                      key={chip}
                      onClick={() => {
                        void sendMessage(chip);
                      }}
                      type="button"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((message) =>
              message.role === "user" ? (
                <article
                  className="border-rule bg-paper rounded-md border px-3.5 py-2.5"
                  data-role="user"
                  data-slot="tutor-turn"
                  key={message.id}
                >
                  <p className="text-pencil text-xs font-medium">You</p>
                  <p className="text-ink mt-1 text-sm leading-6 break-words whitespace-pre-wrap text-pretty">
                    {message.content}
                  </p>
                </article>
              ) : (
                <article
                  className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5"
                  data-role="assistant"
                  data-slot="tutor-turn"
                  key={message.id}
                >
                  <p className="text-accent text-xs font-medium">Tutor</p>
                  <div className="text-ink [&_code]:bg-paper [&_pre]:bg-paper mt-1.5 text-sm leading-6">
                    <MarkdownContent content={message.content} />
                  </div>
                  <div className="border-rule mt-2.5 flex items-center gap-3 border-t pt-2">
                    <Button
                      className="h-7 px-1 text-xs"
                      onClick={() => {
                        handleAppend(message.id, message.content);
                      }}
                      type="button"
                      variant="text"
                    >
                      Append to Notes
                    </Button>
                    {appendedMessageId === message.id ? (
                      <span className="text-accent text-xs font-medium" role="status">
                        Appended to Notes
                      </span>
                    ) : null}
                  </div>
                </article>
              ),
            )}

            {streamingUserText ? (
              <article
                className="border-rule bg-paper rounded-md border px-3.5 py-2.5"
                data-role="user"
                data-slot="tutor-turn"
              >
                <p className="text-pencil text-xs font-medium">You</p>
                <p className="text-ink mt-1 text-sm leading-6 break-words whitespace-pre-wrap text-pretty">
                  {streamingUserText}
                </p>
              </article>
            ) : null}

            {isStreaming ? (
              <article
                className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5"
                data-role="assistant"
                data-slot="tutor-turn"
              >
                <p className="text-accent text-xs font-medium">Tutor</p>
                <div className="text-ink [&_code]:bg-paper [&_pre]:bg-paper mt-1.5 text-sm leading-6">
                  {streamingAssistantText.length > 0 ? (
                    <MarkdownContent content={streamingAssistantText} />
                  ) : (
                    <ThinkingDots label="Thinking…" size="sm" tone="graphite" />
                  )}
                </div>
              </article>
            ) : null}
          </div>

          {errorMessage ? (
            <p
              className="bg-alarm-wash text-alarm shrink-0 rounded-md px-3 py-2 text-xs"
              role="alert"
            >
              {errorMessage}
            </p>
          ) : null}

          <form
            className={cn(
              "border-rule-strong bg-paper focus-within:border-ink flex shrink-0 items-end gap-2 rounded-md border px-2.5 py-2 transition-colors",
              isLocked && "opacity-60",
            )}
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage(draft);
            }}
          >
            <textarea
              aria-label="Ask Tutor"
              className="text-ink placeholder:text-pencil max-h-[140px] min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent text-[16px] leading-[22px] focus:outline-none disabled:cursor-not-allowed md:text-sm md:leading-5"
              disabled={isLocked || isStreaming}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void sendMessage(draft);
                }
              }}
              placeholder={isLocked ? "Unlock this Step to ask Tutor" : "Ask about this Step…"}
              ref={textareaRef}
              rows={1}
              value={draft}
            />
            <button
              aria-busy={isStreaming || undefined}
              aria-label="Send"
              className={cn(
                "inline-flex size-[var(--hit)] shrink-0 items-center justify-center rounded-md border transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed motion-reduce:transition-none motion-reduce:active:scale-100 md:size-7",
                canSend
                  ? "border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover cursor-pointer"
                  : "border-rule bg-paper-2 text-pencil opacity-65",
              )}
              disabled={!canSend}
              type="submit"
            >
              {isStreaming ? (
                <Spinner className="size-3.5 text-current" size="sm" tone="current" />
              ) : (
                <svg
                  aria-hidden="true"
                  className="size-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.8}
                  viewBox="0 0 24 24"
                >
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              )}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

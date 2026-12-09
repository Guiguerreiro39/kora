import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import {
  applyStepTutorTurnToCache,
  streamStepTutorMessage,
  useResetStepTutor,
  useStepTutorMessages,
} from "@/features/progress/api/step-tutor";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { ThinkingDots } from "@/shared/ui/loader";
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
  const draftRef = React.useRef(draft);
  draftRef.current = draft;

  const isStreamingRef = React.useRef(isStreaming);
  isStreamingRef.current = isStreaming;

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      if (appendTimerRef.current) {
        clearTimeout(appendTimerRef.current);
        appendTimerRef.current = null;
      }
    };
  }, []);

  const messages = data?.messages ?? [];
  const canReset = messages.length > 0 && !isLocked && !isStreaming;

  const { mutateAsync: resetMutateAsync, isPending: isResetPending } = resetMutation;

  const handleReset = React.useCallback(() => {
    if (!canReset || isResetPending) {
      return;
    }
    setErrorMessage(null);
    void resetMutateAsync().catch((err: unknown) => {
      const msg =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "Could not reset Tutor thread. Please try again.";
      setErrorMessage(msg);
    });
  }, [canReset, isResetPending, resetMutateAsync]);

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
            setStreamingUserText(null);
            setStreamingAssistantText("");
            setIsStreaming(false);
            isStreamingRef.current = false;
          },
          onStreamError: (err) => {
            sawError = true;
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
          setStreamingUserText(null);
          setStreamingAssistantText("");
          setIsStreaming(false);
          isStreamingRef.current = false;
        }
      }
    },
    [isLocked, pathId, queryClient, stepId],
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
      setDraft(pendingPrompt.text);
      return;
    }
    void sendMessage(pendingPrompt.text);
  }, [isLocked, onPendingPromptConsumed, pendingPrompt, sendMessage]);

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
      <div className="wide:hidden mb-3 flex items-center justify-between gap-2">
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
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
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
                <div className="flex justify-end" key={message.id}>
                  <div className="border-rule bg-paper-2 text-ink max-w-[92%] rounded-md border px-3 py-2 text-sm leading-6 text-pretty">
                    {message.content}
                  </div>
                </div>
              ) : (
                <div className="space-y-2" key={message.id}>
                  <div className="text-ink text-sm leading-6">
                    <MarkdownContent content={message.content} />
                  </div>
                  <div className="flex items-center gap-3">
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
                </div>
              ),
            )}

            {streamingUserText ? (
              <div className="flex justify-end">
                <div className="border-rule bg-paper-2 text-ink max-w-[92%] rounded-md border px-3 py-2 text-sm leading-6 text-pretty">
                  {streamingUserText}
                </div>
              </div>
            ) : null}

            {isStreaming ? (
              <div className="space-y-2">
                {streamingAssistantText.length > 0 ? (
                  <MarkdownContent content={streamingAssistantText} />
                ) : (
                  <ThinkingDots label="Thinking…" size="sm" tone="graphite" />
                )}
              </div>
            ) : null}
          </div>

          {errorMessage ? (
            <p className="bg-alarm-wash text-alarm rounded-md px-3 py-2 text-xs" role="alert">
              {errorMessage}
            </p>
          ) : null}

          <form
            className={cn(
              "border-rule-strong bg-paper focus-within:border-ink rounded-md border p-2 transition-colors",
              isLocked && "opacity-60",
            )}
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage(draft);
            }}
          >
            <textarea
              aria-label="Ask Tutor"
              className="text-ink placeholder:text-pencil w-full resize-none border-0 bg-transparent text-sm leading-6 focus:outline-none disabled:cursor-not-allowed"
              disabled={isLocked || isStreaming}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage(draft);
                }
              }}
              placeholder={isLocked ? "Unlock this Step to ask Tutor" : "Ask about this Step…"}
              rows={2}
              value={draft}
            />
            <div className="flex items-center justify-end pt-1">
              <Button
                busy={isStreaming}
                className="h-8 px-3 text-xs"
                disabled={isLocked || isStreaming || draft.trim().length === 0}
                type="submit"
                variant="go"
              >
                Send
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

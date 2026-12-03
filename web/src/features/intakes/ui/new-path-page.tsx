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
  useCreateIntake,
  useGenerateDraftPath,
  useStartPathFromIntake,
} from "@/features/intakes/api/intakes";
import { DraftPathPreview } from "@/features/intakes/ui/draft-path-preview";
import { decodeApiError } from "@/shared/api/contracts";
import { getGetApiV1AiQuotasQueryKey } from "@/shared/api/generated/endpoints";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";

type MobileTab = "chat" | "draft";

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

export function NewPathPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const createIntake = useCreateIntake();
  const generateDraft = useGenerateDraftPath();
  const startPath = useStartPathFromIntake();

  const [topicInput, setTopicInput] = React.useState("");
  const [intake, setIntake] = React.useState<IntakeData | null>(null);
  const [messages, setMessages] = React.useState<readonly IntakeMessageData[]>([]);
  const [draftPath, setDraftPath] = React.useState<DraftPathData | null>(null);
  const [verificationSummary, setVerificationSummary] =
    React.useState<UrlVerificationSummaryData | null>(null);
  const [replyInput, setReplyInput] = React.useState("");
  const [streamingReply, setStreamingReply] = React.useState<string | null>(null);
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [mobileTab, setMobileTab] = React.useState<MobileTab>("chat");

  const topicInputId = React.useId();
  const replyInputId = React.useId();
  const abortRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isBusy = isStreaming || generateDraft.isPending || startPath.isPending;

  async function handleStartIntake(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    try {
      const created = await createIntake.mutateAsync(topicInput.trim());
      setIntake(created);
      setMessages(created.messages);
      setDraftPath(created.draftPath);
      setVerificationSummary(null);
      setMobileTab("chat");
    } catch (err) {
      setErrorMessage(formatErrorMessage(err, "Could not start Intake. Please try again."));
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!intake || isBusy) {
      return;
    }

    const trimmed = replyInput.trim();
    if (!trimmed) {
      return;
    }

    setErrorMessage(null);
    setReplyInput("");

    const optimisticUserMessage: IntakeMessageData = {
      id: `local-${Date.now()}`,
      role: "user",
      content: trimmed,
      orderIndex: messages.length,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMessage]);
    setIsStreaming(true);
    setStreamingReply("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamIntakeMessage(intake.id, trimmed, {
        signal: controller.signal,
        onChunk: (delta) => {
          setStreamingReply((prev) => (prev ?? "") + delta);
        },
        onDraft: (nextDraft, summary) => {
          setDraftPath(nextDraft);
          setVerificationSummary(summary ?? null);
        },
        onDone: ({ intake: updatedIntake, verificationSummary: summary }) => {
          setIntake(updatedIntake);
          setMessages(updatedIntake.messages);
          if (updatedIntake.draftPath) {
            setDraftPath(updatedIntake.draftPath);
          }
          if (summary) {
            setVerificationSummary(summary);
          }
        },
        onStreamError: (streamErr) => {
          setErrorMessage(streamErr.message);
        },
      });
      void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setErrorMessage(formatErrorMessage(err, "Could not send your reply. Please try again."));
        setMessages((prev) => prev.filter((msg) => msg.id !== optimisticUserMessage.id));
        setReplyInput(trimmed);
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      setStreamingReply(null);
    }
  }

  async function handleGenerateNow() {
    if (!intake || isBusy) {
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
    if (!intake || !draftPath || isBusy) {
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

  if (!intake) {
    return (
      <main className="max-w-[var(--column)] min-w-0 flex-1">
        <header className="border-rule border-b pb-6">
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            New Path
          </h1>
          <p className="text-graphite mt-2 max-w-[52ch] text-pretty">
            Describe any topic you want to master. Kora asks a few focused clarifying questions,
            builds a Search-grounded Draft Path with verified Resources, and lets you inspect the
            full plan before starting.
          </p>
        </header>

        <form className="mt-6 space-y-4" onSubmit={handleStartIntake}>
          <div className="grid gap-1.5">
            <label className="text-ink text-sm font-medium" htmlFor={topicInputId}>
              What do you want to learn?
            </label>
            <Input
              autoFocus
              disabled={createIntake.isPending}
              id={topicInputId}
              maxLength={300}
              name="topic"
              onChange={(e) => {
                setTopicInput(e.target.value);
              }}
              placeholder="e.g. PostgreSQL query tuning, Rust async internals, Kubernetes security"
              value={topicInput}
            />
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
      </main>
    );
  }

  const draftStepCount = draftPath
    ? draftPath.chapters.reduce((sum, ch) => sum + ch.steps.length, 0)
    : 0;

  return (
    <main className="min-w-0 flex-1">
      <header className="border-rule flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
            {intake.topic ? `Intake: ${intake.topic}` : "New Path Intake"}
          </h1>
          <p className="text-graphite mt-1 text-sm text-pretty">
            Share your background, goal, time budget, and preferred resources—or generate a Draft
            Path right away.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            busy={generateDraft.isPending}
            disabled={isBusy}
            onClick={handleGenerateNow}
            type="button"
            variant="line"
          >
            {draftPath ? "Regenerate draft" : "Generate now"}
          </Button>
          <Button
            busy={startPath.isPending}
            disabled={!draftPath || isBusy}
            onClick={handleStartPath}
            type="button"
            variant="go"
          >
            Start Path
          </Button>
        </div>
      </header>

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
            "min-h-[var(--hit)] flex-1 cursor-pointer border-b-2 px-3 text-sm font-medium transition-colors",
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
            "min-h-[var(--hit)] flex-1 cursor-pointer border-b-2 px-3 text-sm font-medium transition-colors",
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

          <form className="mt-4 space-y-3" onSubmit={handleSendReply}>
            <div className="grid gap-1.5">
              <label className="text-ink text-sm font-medium" htmlFor={replyInputId}>
                Your reply
              </label>
              <textarea
                className="border-rule-strong bg-paper text-ink placeholder:text-pencil min-h-[84px] w-full resize-y rounded-md border px-3 py-2.5 text-[16px] leading-[22px] transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                disabled={isBusy}
                id={replyInputId}
                maxLength={4000}
                name="reply"
                onChange={(e) => {
                  setReplyInput(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Share your experience level, target goal, or weekly time budget…"
                rows={3}
                value={replyInput}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <p className="text-pencil text-xs">Press Enter to send, Shift+Enter for a newline.</p>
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
            isGenerating={generateDraft.isPending}
            verificationSummary={verificationSummary}
          />
        </div>
      </div>
    </main>
  );
}

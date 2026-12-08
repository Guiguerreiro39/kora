// THROWAWAY PROTOTYPE (#95): Atomic shared widgets for the Step Workspace layout variants.
// Variants own their own page structure and breakpoints; this file holds only leaf widgets.

import { m } from "motion/react";
import * as React from "react";
import type {
  PrototypeGuideState,
  PrototypeTutorMessage,
} from "@/features/progress/ui/prototype/step-workspace-prototype-data";
import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { formatResourceKind } from "@/shared/lib/resource-kind";
import { isSafeExternalUrl } from "@/shared/lib/url";
import { cn } from "@/shared/lib/utils";
import { parseVideoEmbed } from "@/shared/lib/video-embed";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Spinner, ThinkingDots } from "@/shared/ui/loader";
import { MarkdownContent } from "@/shared/ui/markdown-content";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface GuideSectionChunk {
  id: string;
  heading: string;
  shortLabel: string;
  markdown: string;
}

const SHORT_LABEL_MAP: Record<string, string> = {
  "How to approach this Step": "Approach",
  "Core Concepts & Mental Models": "Concepts",
  "Worked Example: Vulnerable vs. Parameterized": "Example",
  "Worked Example: Inspecting a Raw POST Request": "Example",
  "Common Pitfalls": "Pitfalls",
  "Quick Self-Check": "Self-Check",
  "Deliverable & Approach": "Deliverable",
  "Key Concepts & Pitfalls": "Concepts",
  "Verification Checklist": "Checklist",
  "Stuck? Next Moves": "Next Moves",
};

export function splitGuideMarkdownSections(markdown: string): GuideSectionChunk[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const chunks: GuideSectionChunk[] = [];
  let currentHeading = "";
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join("\n").trim();
    if (!content) {
      return;
    }
    const slug = (currentHeading || `section-${chunks.length + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    chunks.push({
      id: `guide-${slug}`,
      heading: currentHeading,
      shortLabel: SHORT_LABEL_MAP[currentHeading] ?? (currentHeading || "Guide"),
      markdown: content,
    });
  };

  for (const line of lines) {
    const match = /^##\s+(.+)$/.exec(line);
    if (match) {
      flush();
      currentHeading = match[1]?.trim() ?? "";
      buffer = [line];
    } else {
      buffer.push(line);
    }
  }
  flush();

  return chunks;
}

/* -------------------------------------------------------------------------- */
/* Breadcrumb                                                                 */
/* -------------------------------------------------------------------------- */

export interface PrototypeBreadcrumbProps {
  detail: StepDetailView;
  onPrevStep?: () => void;
  onNextStep?: () => void;
  rightSlot?: React.ReactNode;
}

export function PrototypeBreadcrumb({
  detail,
  onPrevStep,
  onNextStep,
  rightSlot,
}: PrototypeBreadcrumbProps) {
  const { path, chapter, step, previousStep, nextStep } = detail;
  const isCompleted = step.completedAt !== null;
  const isLocked = step.lockState === "locked";
  const breadcrumbStatus = isCompleted ? "Done" : isLocked ? "Locked" : null;

  return (
    <div className="border-rule bg-paper sticky top-[52px] z-10 -mx-4 -mt-5 mb-5 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2 md:top-0 md:-mx-8 md:-mt-10 md:mb-6 md:px-8">
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="m-0 flex min-w-0 list-none items-center gap-1.5 p-0 text-sm">
          <li className="min-w-0 shrink">
            <button
              className="text-graphite hover:text-ink inline-flex min-h-[var(--hit)] max-w-full cursor-pointer items-center gap-1 border-0 bg-transparent p-0 font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px]"
              onClick={() => {}}
              type="button"
            >
              <svg
                aria-hidden="true"
                className="size-3.5 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.6}
                viewBox="0 0 24 24"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span className="truncate">{path.title}</span>
            </button>
          </li>
          <li aria-hidden="true" className="text-rule-strong shrink-0 select-none">
            /
          </li>
          <li aria-current="page" className="text-pencil min-w-0 truncate tabular-nums">
            Chapter {chapter.number}, Step {step.number}
          </li>
        </ol>
      </nav>

      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
        {rightSlot}

        {breadcrumbStatus ? (
          <span
            className={
              isCompleted
                ? "text-accent hidden text-xs font-medium sm:inline"
                : "text-pencil hidden text-xs font-medium sm:inline"
            }
          >
            {breadcrumbStatus}
          </span>
        ) : null}

        <span className="text-ink font-mono text-xs font-medium tracking-normal tabular-nums">
          {step.xp} XP
        </span>

        <div className="border-rule flex items-center gap-1 border-l pl-2">
          <button
            aria-label={previousStep ? `Previous Step: ${previousStep.title}` : "No previous Step"}
            className={cn(
              "inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center gap-1 rounded-md border-0 bg-transparent px-1.5 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px] md:min-w-[32px]",
              previousStep && onPrevStep
                ? "text-graphite hover:bg-paper-2 hover:text-ink cursor-pointer"
                : "text-pencil cursor-not-allowed opacity-45",
            )}
            disabled={!previousStep || !onPrevStep}
            onClick={onPrevStep}
            title={previousStep ? `Previous Step: ${previousStep.title}` : undefined}
            type="button"
          >
            <svg
              aria-hidden="true"
              className="size-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.6}
              viewBox="0 0 24 24"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            {previousStep ? (
              <span
                aria-hidden="true"
                className="text-pencil wide:inline hidden font-mono text-xs font-medium"
              >
                [
              </span>
            ) : null}
          </button>

          <button
            aria-label={nextStep ? `Next Step: ${nextStep.title}` : "No next Step"}
            className={cn(
              "inline-flex min-h-[var(--hit)] min-w-[var(--hit)] items-center justify-center gap-1 rounded-md border-0 bg-transparent px-1.5 transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px] md:min-w-[32px]",
              nextStep && onNextStep
                ? "text-graphite hover:bg-paper-2 hover:text-ink cursor-pointer"
                : "text-pencil cursor-not-allowed opacity-45",
            )}
            disabled={!nextStep || !onNextStep}
            onClick={onNextStep}
            title={nextStep ? `Next Step: ${nextStep.title}` : undefined}
            type="button"
          >
            {nextStep ? (
              <span
                aria-hidden="true"
                className="text-pencil wide:inline hidden font-mono text-xs font-medium"
              >
                ]
              </span>
            ) : null}
            <svg
              aria-hidden="true"
              className="size-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.6}
              viewBox="0 0 24 24"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Study Guide                                                                */
/* -------------------------------------------------------------------------- */

export interface PrototypeStudyGuideBlockProps {
  guideState: PrototypeGuideState;
  markdown: string;
  streamedMarkdown: string;
  generatedAt: string | null;
  completionMode: "quiz" | "manual";
  isLocked: boolean;
  isCompleted: boolean;
  selfCheckPrompts?: readonly string[];
  onGenerate: () => void;
  onRegenerate: () => void;
  onCancelStream: () => void;
  onAskTutorPrompt?: (prompt: string) => void;
  onHandoffAction?: () => void;
  showSectionJumpStrip?: boolean;
  className?: string;
}

export function PrototypeStudyGuideBlock({
  guideState,
  markdown,
  streamedMarkdown,
  generatedAt,
  completionMode,
  isLocked,
  isCompleted,
  selfCheckPrompts = [],
  onGenerate,
  onRegenerate,
  onCancelStream,
  onAskTutorPrompt,
  onHandoffAction,
  showSectionJumpStrip = false,
  className,
}: PrototypeStudyGuideBlockProps) {
  const headingId = React.useId();
  const activeMarkdown = guideState === "streaming" ? streamedMarkdown : markdown;
  const sections = React.useMemo(
    () => splitGuideMarkdownSections(activeMarkdown),
    [activeMarkdown],
  );

  const handoffLabel = isCompleted
    ? "Practice Quiz"
    : completionMode === "manual"
      ? "Mark complete"
      : "Take Quiz";

  return (
    <section aria-labelledby={headingId} className={cn("border-rule border-t pt-5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
            Study Guide
          </h2>
          {guideState === "ready" && generatedAt ? (
            <span className="text-pencil font-mono text-xs tabular-nums">
              Generated {formatDoneDate(generatedAt, DEFAULT_TIME_ZONE)}
            </span>
          ) : null}
        </div>

        {guideState === "ready" ? (
          <Button
            className="md:h-8 md:px-3 md:text-xs"
            disabled={isLocked}
            onClick={onRegenerate}
            type="button"
            variant="line"
          >
            Regenerate
          </Button>
        ) : guideState === "streaming" ? (
          <Button
            className="md:h-8 md:px-3 md:text-xs"
            onClick={onCancelStream}
            type="button"
            variant="line"
          >
            Cancel
          </Button>
        ) : null}
      </div>

      {guideState === "empty" ? (
        <div className="border-rule bg-paper-2 mt-3 rounded-md border px-4 py-5">
          <p className="text-ink text-sm font-medium">
            {completionMode === "manual"
              ? "Generate an on-demand hands-on Study Guide"
              : "Generate an on-demand Study Guide for this Step"}
          </p>
          <p className="text-graphite mt-1.5 max-w-[60ch] text-sm text-pretty">
            {isLocked
              ? "Study Guide generation unlocks once earlier Steps are completed. You can still read the Study Brief and Resources ahead of time."
              : completionMode === "manual"
                ? "Includes a step-by-step deliverable approach, key pitfalls, verification checklist, and debugging moves tailored to your Intake Brief."
                : "Includes core mental models, a worked example, common pitfalls, and quick self-check prompts calibrated to your background—saved to this Step once generated."}
          </p>
          <div className="mt-4">
            <Button
              className="max-md:w-full"
              disabled={isLocked}
              onClick={onGenerate}
              type="button"
              variant="go"
            >
              Generate Study Guide
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {guideState === "streaming" ? (
            <div className="border-rule bg-paper-2 flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5">
              <ThinkingDots label="Drafting Study Guide…" size="sm" tone="accent" />
              <span className="text-pencil font-mono text-xs tabular-nums">Streaming</span>
            </div>
          ) : null}

          {showSectionJumpStrip && guideState === "ready" && sections.length > 1 ? (
            <nav
              aria-label="Study Guide sections"
              className="border-rule flex flex-wrap items-center gap-1.5 border-b pb-3"
            >
              {sections.map((section) => (
                <a
                  className="border-rule text-graphite hover:border-rule-strong hover:text-ink rounded-md border px-2.5 py-1 text-xs font-medium no-underline transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                  href={`#${section.id}`}
                  key={section.id}
                >
                  {section.shortLabel}
                </a>
              ))}
            </nav>
          ) : null}

          <div className="space-y-5">
            {sections.map((section) => {
              const isSelfCheck = section.heading === "Quick Self-Check";
              return (
                <div className="scroll-mt-16" id={section.id} key={section.id}>
                  <MarkdownContent content={section.markdown} />
                  {isSelfCheck &&
                  guideState === "ready" &&
                  onAskTutorPrompt &&
                  !isLocked &&
                  selfCheckPrompts.length > 0 ? (
                    <div className="border-rule bg-paper-2 mt-3 rounded-md border px-3.5 py-3">
                      <p className="text-graphite text-xs font-medium">
                        Check an answer directly with the Step Tutor:
                      </p>
                      <div className="mt-2 flex flex-col gap-1.5">
                        {selfCheckPrompts.map((prompt) => (
                          <button
                            className="text-accent hover:bg-paper flex min-h-[36px] cursor-pointer items-center justify-between gap-3 rounded-md border-0 bg-transparent px-2 py-1 text-left text-xs font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none"
                            key={prompt}
                            onClick={() => {
                              onAskTutorPrompt(`Help me check my understanding of: ${prompt}`);
                            }}
                            type="button"
                          >
                            <span className="text-ink min-w-0 truncate font-normal">{prompt}</span>
                            <span className="shrink-0">Ask Tutor</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {guideState === "ready" && !isLocked && onHandoffAction ? (
            <div className="border-rule bg-accent-wash flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3">
              <div className="min-w-0">
                <p className="text-ink text-sm font-medium">
                  {isCompleted
                    ? "Ready for a quick refresher?"
                    : completionMode === "manual"
                      ? "Finished the hands-on deliverable?"
                      : "Ready to verify what you learned?"}
                </p>
                <p className="text-graphite text-xs text-pretty">
                  {completionMode === "manual"
                    ? "Use the checklist above, then mark this Step complete."
                    : "The Study Guide is formative—score 80% or higher on the Quiz to complete this Step."}
                </p>
              </div>
              <Button
                className="max-sm:w-full"
                onClick={onHandoffAction}
                type="button"
                variant="go"
              >
                {handoffLabel}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Tutor                                                                      */
/* -------------------------------------------------------------------------- */

export interface PrototypeTutorPanelProps {
  messages: readonly PrototypeTutorMessage[];
  isStreaming: boolean;
  streamingReply: string | null;
  starterChips: readonly string[];
  isLocked: boolean;
  composerValue: string;
  onComposerChange: (value: string) => void;
  onSendMessage: (text: string) => void;
  onReset: () => void;
  onAppendToNotes: (content: string) => void;
  headerRight?: React.ReactNode;
  hideHeader?: boolean;
  className?: string;
}

export function PrototypeTutorPanel({
  messages,
  isStreaming,
  streamingReply,
  starterChips,
  isLocked,
  composerValue,
  onComposerChange,
  onSendMessage,
  onReset,
  onAppendToNotes,
  headerRight,
  hideHeader = false,
  className,
}: PrototypeTutorPanelProps) {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const [appendedId, setAppendedId] = React.useState<string | null>(null);
  const canSend = !isLocked && !isStreaming && composerValue.trim().length > 0;

  const messageCount = messages.length;
  const streamingLength = streamingReply?.length ?? 0;

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || (messageCount === 0 && !isStreaming && streamingLength === 0)) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [messageCount, isStreaming, streamingLength]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSend) {
      return;
    }
    onSendMessage(composerValue.trim());
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {!hideHeader ? (
        <div className="border-rule flex shrink-0 items-center justify-between gap-3 border-b pb-3">
          <div>
            <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Tutor</h2>
            <p className="text-pencil text-xs">Step-scoped adaptive mentor · Read-only</p>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 0 && !isLocked ? (
              <Button
                className="md:h-8 md:px-2.5 md:text-xs"
                disabled={isStreaming}
                onClick={onReset}
                type="button"
                variant="line"
              >
                Reset
              </Button>
            ) : null}
            {headerRight}
          </div>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 pr-1" ref={scrollRef}>
        {isLocked ? (
          <div className="border-rule bg-paper-2 rounded-md border px-4 py-4">
            <p className="text-ink text-sm font-medium">Tutor is locked for this Step</p>
            <p className="text-graphite mt-1 text-sm text-pretty">
              Complete earlier Steps in sequence to unlock interactive tutoring for this Step.
            </p>
          </div>
        ) : messages.length === 0 && !isStreaming ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <p className="text-ink text-sm font-medium">Ask anything about this Step</p>
              <p className="text-graphite text-sm text-pretty">
                Your Tutor sees this Step’s Study Brief, Study Guide, Resources, and your Notes—and
                stays strictly isolated from active Quiz questions.
              </p>
            </div>
            {starterChips.length > 0 ? (
              <div className="space-y-2">
                <p className="text-pencil text-xs font-medium">Try starting with</p>
                <div className="flex flex-col gap-2">
                  {starterChips.map((chip) => (
                    <button
                      className="border-rule bg-paper text-ink hover:border-rule-strong hover:bg-paper-2 min-h-[var(--hit)] cursor-pointer rounded-md border px-3 py-2 text-left text-sm transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[36px]"
                      key={chip}
                      onClick={() => {
                        onSendMessage(chip);
                      }}
                      type="button"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <ol aria-live="polite" className="m-0 list-none space-y-4 p-0">
            {messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <li className="min-w-0" key={msg.id}>
                    <div className="border-rule bg-paper-2 rounded-md border px-3.5 py-2.5">
                      <span className="text-graphite text-xs font-medium">You</span>
                      <p className="text-ink mt-1 text-sm leading-[20px] text-pretty whitespace-pre-wrap">
                        {msg.content}
                      </p>
                    </div>
                  </li>
                );
              }

              const justAppended = appendedId === msg.id;
              return (
                <li className="min-w-0" key={msg.id}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-accent text-xs font-medium">Tutor</span>
                    <button
                      className="text-pencil hover:text-ink cursor-pointer border-0 bg-transparent p-0 text-xs font-medium underline-offset-4 hover:underline"
                      onClick={() => {
                        onAppendToNotes(msg.content);
                        setAppendedId(msg.id);
                        window.setTimeout(() => {
                          setAppendedId((curr) => (curr === msg.id ? null : curr));
                        }, 1800);
                      }}
                      type="button"
                    >
                      {justAppended ? "Appended to Notes" : "Append to Notes"}
                    </button>
                  </div>
                  <div className="mt-1.5">
                    <MarkdownContent className="text-sm leading-[20px]" content={msg.content} />
                  </div>
                </li>
              );
            })}

            {isStreaming ? (
              <li className="min-w-0">
                <span className="text-accent text-xs font-medium">Tutor</span>
                {streamingReply ? (
                  <div className="mt-1.5">
                    <MarkdownContent className="text-sm leading-[20px]" content={streamingReply} />
                  </div>
                ) : (
                  <div className="mt-2">
                    <ThinkingDots label="Tutor is thinking" size="sm" tone="accent" />
                  </div>
                )}
              </li>
            ) : null}
          </ol>
        )}
      </div>

      <form className="border-rule shrink-0 border-t pt-3" onSubmit={handleSubmit}>
        <div className="border-rule-strong bg-paper focus-within:border-accent focus-within:outline-accent rounded-md border transition-colors duration-[var(--t-press)] ease-out focus-within:outline-2 focus-within:outline-offset-2 motion-reduce:transition-none">
          <textarea
            className="text-ink placeholder:text-pencil block max-h-[120px] min-h-[44px] w-full resize-none border-0 bg-transparent px-3 pt-2.5 pb-1.5 text-[16px] leading-[22px] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 md:text-sm"
            disabled={isLocked}
            onChange={(e) => {
              onComposerChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) {
                  onSendMessage(composerValue.trim());
                }
              }
            }}
            placeholder={
              isLocked ? "Unlock this Step to message the Tutor" : "Ask a question or test an idea…"
            }
            rows={2}
            value={composerValue}
          />
          <div className="border-rule flex items-center justify-between gap-2 border-t px-2.5 py-1.5">
            <span className="text-pencil truncate text-xs">
              {isLocked ? "Read-only preview" : "Enter to send"}
            </span>
            <button
              aria-busy={isStreaming || undefined}
              className={cn(
                "inline-flex min-h-[32px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-[color,background-color,border-color,transform] duration-[var(--t-press)] ease-out active:scale-[0.985] disabled:cursor-not-allowed motion-reduce:transition-none",
                canSend
                  ? "border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover"
                  : "border-rule bg-paper-2 text-pencil opacity-65",
              )}
              disabled={!canSend}
              type="submit"
            >
              {isStreaming ? <Spinner size="sm" tone="current" /> : null}
              <span>Send</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Notes                                                                      */
/* -------------------------------------------------------------------------- */

export interface PrototypeNotesPanelProps {
  value: string;
  onChange: (next: string) => void;
  saveStatus: "idle" | "saving" | "saved";
  variant?: "inline" | "rail";
  hideHeading?: boolean;
  className?: string;
}

export function PrototypeNotesPanel({
  value,
  onChange,
  saveStatus,
  variant = "rail",
  hideHeading = false,
  className,
}: PrototypeNotesPanelProps) {
  const [mode, setMode] = React.useState<"write" | "preview">("write");
  const switcherId = React.useId();

  return (
    <section className={cn("flex min-h-0 flex-col", className)}>
      {!hideHeading ? (
        <h2 className="text-ink text-base font-semibold tracking-[-0.01em]">Notes</h2>
      ) : null}

      <div className={cn("space-y-3", !hideHeading && "mt-3")}>
        <div className="border-rule flex flex-wrap items-center justify-between gap-3 border-b">
          <div className="-mb-px flex items-center gap-4">
            {(["write", "preview"] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  aria-pressed={active}
                  className={cn(
                    "relative inline-flex min-h-[var(--hit)] cursor-pointer items-center border-0 bg-transparent pb-2 text-sm font-medium capitalize transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[32px]",
                    active ? "text-ink" : "text-graphite hover:text-ink",
                  )}
                  key={tab}
                  onClick={() => {
                    setMode(tab);
                  }}
                  type="button"
                >
                  <span>{tab}</span>
                  {active ? (
                    <m.span
                      aria-hidden="true"
                      className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
                      layoutId={`proto-note-mode-${switcherId}`}
                      transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <p
            aria-live="polite"
            className="text-pencil inline-flex items-center gap-1.5 pb-1.5 text-xs"
          >
            {saveStatus === "saving" ? (
              <>
                <Spinner size="sm" tone="accent" />
                <span>Saving…</span>
              </>
            ) : saveStatus === "saved" ? (
              "Saved"
            ) : null}
          </p>
        </div>

        {mode === "write" ? (
          <textarea
            aria-label="Step Note"
            className={cn(
              "border-rule-strong bg-paper text-ink placeholder:text-pencil w-full resize-y rounded-md border px-3 py-2 text-[16px] leading-6 transition-colors md:text-sm",
              variant === "rail" ? "wide:min-h-64 min-h-44" : "min-h-36",
            )}
            onChange={(e) => {
              onChange(e.target.value);
            }}
            placeholder="Write your own notes for this Step. Markdown is supported."
            value={value}
          />
        ) : (
          <div
            className={cn(
              "border-rule bg-paper-2 [&_code]:bg-paper [&_pre]:bg-paper rounded-md border px-4 py-3",
              variant === "rail" ? "wide:min-h-64 min-h-44" : "min-h-36",
            )}
          >
            {value.trim().length > 0 ? (
              <MarkdownContent className="text-sm leading-[20px]" content={value} />
            ) : (
              <p className="text-pencil text-sm">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Resources                                                                  */
/* -------------------------------------------------------------------------- */

export interface PrototypeResourcesListProps {
  resources: readonly ResourceView[];
  onAddResource: (title: string, url: string) => void;
  onRemoveResource: (id: string) => void;
  hideHeading?: boolean;
  className?: string;
}

export function PrototypeResourcesList({
  resources,
  onAddResource,
  onRemoveResource,
  hideHeading = false,
  className,
}: PrototypeResourcesListProps) {
  const [showAdd, setShowAdd] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [playingId, setPlayingId] = React.useState<string | null>(null);

  return (
    <div className={className}>
      {!hideHeading ? (
        <h2 className="text-ink mb-3 text-base font-semibold tracking-[-0.01em]">Resources</h2>
      ) : null}

      {resources.length > 0 ? (
        <ul className="border-rule divide-rule list-none divide-y border-y p-0">
          {resources.map((resource) => {
            const safeHref = isSafeExternalUrl(resource.url) ? resource.url : null;
            const videoEmbed = parseVideoEmbed(resource.url, resource.ogImageUrl);
            const kindLabel = formatResourceKind(resource.kind);

            if (videoEmbed && safeHref) {
              const isPlaying = playingId === resource.id;
              return (
                <li className="py-3" key={resource.id}>
                  <div className="border-rule overflow-hidden rounded-md border">
                    <div className="bg-paper-2 relative aspect-video w-full overflow-hidden">
                      {isPlaying ? (
                        <iframe
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="h-full w-full border-0"
                          referrerPolicy="strict-origin-when-cross-origin"
                          src={videoEmbed.embedUrl}
                          title={resource.title}
                        />
                      ) : (
                        <button
                          aria-label={`Play video: ${resource.title}`}
                          className="group bg-paper-2 text-ink relative flex h-full w-full cursor-pointer items-center justify-center border-0 p-0"
                          onClick={() => {
                            setPlayingId(resource.id);
                          }}
                          type="button"
                        >
                          <span className="border-rule-strong bg-paper text-ink group-hover:border-accent group-hover:text-accent flex size-12 items-center justify-center rounded-md border transition-colors duration-[var(--t-press)] ease-out">
                            <svg
                              aria-hidden="true"
                              className="size-5 translate-x-[1px]"
                              fill="none"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={1.6}
                              viewBox="0 0 24 24"
                            >
                              <path d="M8 6l10 6-10 6V6z" />
                            </svg>
                          </span>
                        </button>
                      )}
                    </div>
                    <div className="border-rule bg-paper flex min-h-[var(--hit)] items-center justify-between gap-3 border-t px-3 py-2">
                      <a
                        className="group hover:bg-paper-2 grid min-h-[var(--hit)] min-w-0 flex-1 grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 rounded-md px-1 py-1 no-underline"
                        href={safeHref}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <span className="text-ink min-w-0 font-medium text-pretty group-hover:underline">
                          {resource.title}
                        </span>
                        <span className="text-pencil col-start-1 flex min-w-0 items-baseline gap-2 text-sm">
                          <span className="shrink-0">Video</span>
                          <span className="truncate">{resource.domain}</span>
                        </span>
                        <svg
                          aria-hidden="true"
                          className="text-pencil group-hover:text-ink col-start-2 row-span-2 row-start-1 size-[14px] shrink-0 transition-transform duration-[var(--t-press)] group-hover:translate-x-[1px] group-hover:-translate-y-[1px]"
                          fill="none"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.6}
                          viewBox="0 0 24 24"
                        >
                          <path d="M9 5h10v10M19 5 6 18" />
                        </svg>
                      </a>
                      <Button
                        className="text-pencil hover:text-alarm shrink-0"
                        onClick={() => {
                          onRemoveResource(resource.id);
                        }}
                        type="button"
                        variant="text"
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                </li>
              );
            }

            return (
              <li
                className="flex min-h-[var(--hit)] items-center justify-between gap-3"
                key={resource.id}
              >
                <a
                  className="group hover:bg-paper-2 grid min-h-[var(--hit)] min-w-0 flex-1 grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 px-1 py-2 no-underline transition-colors duration-[var(--t-press)]"
                  href={safeHref ?? "#"}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <span className="text-ink min-w-0 font-medium text-pretty group-hover:underline">
                    {resource.title}
                  </span>
                  <span className="text-pencil col-start-1 flex min-w-0 items-baseline gap-2 text-sm">
                    {kindLabel ? <span className="shrink-0">{kindLabel}</span> : null}
                    <span className="truncate">{resource.domain}</span>
                  </span>
                  <svg
                    aria-hidden="true"
                    className="text-pencil group-hover:text-ink col-start-2 row-span-2 row-start-1 size-[14px] shrink-0 transition-transform duration-[var(--t-press)] group-hover:translate-x-[1px] group-hover:-translate-y-[1px]"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.6}
                    viewBox="0 0 24 24"
                  >
                    <path d="M9 5h10v10M19 5 6 18" />
                  </svg>
                </a>
                <Button
                  className="text-pencil hover:text-alarm shrink-0"
                  onClick={() => {
                    onRemoveResource(resource.id);
                  }}
                  type="button"
                  variant="text"
                >
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-pencil text-sm">No Resources for this Step.</p>
      )}

      {showAdd ? (
        <form
          className="border-rule bg-paper-2 mt-3 space-y-3 rounded-md border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() || !url.trim()) {
              return;
            }
            onAddResource(title.trim(), url.trim());
            setTitle("");
            setUrl("");
            setShowAdd(false);
          }}
        >
          <p className="text-ink text-sm font-semibold">Add a Resource</p>
          <div className="space-y-1.5">
            <label className="text-ink block text-xs font-medium" htmlFor="proto-res-title">
              Title
            </label>
            <Input
              className="bg-paper"
              id="proto-res-title"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="OWASP Cheat Sheet…"
              value={title}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-ink block text-xs font-medium" htmlFor="proto-res-url">
              URL
            </label>
            <Input
              className="bg-paper"
              id="proto-res-url"
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              spellCheck={false}
              type="url"
              value={url}
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              className="max-sm:w-full"
              onClick={() => {
                setShowAdd(false);
              }}
              type="button"
              variant="line"
            >
              Cancel
            </Button>
            <Button className="max-sm:w-full" type="submit" variant="go">
              Add Resource
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3">
          <Button
            aria-expanded={false}
            onClick={() => {
              setShowAdd(true);
            }}
            type="button"
            variant="line"
          >
            <svg
              aria-hidden="true"
              className="size-3.5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.6}
              viewBox="0 0 24 24"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add Resource
          </Button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Quiz / Completion                                                          */
/* -------------------------------------------------------------------------- */

export interface PrototypeQuizBlockProps {
  detail: StepDetailView;
  onComplete: (options?: { override?: boolean }) => void;
  onUntick: () => void;
  quizOpen: boolean;
  onQuizOpenChange: (open: boolean) => void;
  hideBorderTop?: boolean;
  className?: string;
}

export function PrototypeQuizBlock({
  detail,
  onComplete,
  onUntick,
  quizOpen,
  onQuizOpenChange,
  hideBorderTop = false,
  className,
}: PrototypeQuizBlockProps) {
  const { step } = detail;
  const headingId = React.useId();
  const [skipDialogOpen, setSkipDialogOpen] = React.useState(false);
  const [selectedOption, setSelectedOption] = React.useState<number | null>(null);
  const [submitted, setSubmitted] = React.useState(false);

  const isLocked = step.lockState === "locked";
  const isCompleted = step.completedAt !== null;
  const isStickyQuiz = isCompleted && step.completionMethod === "quiz";
  const isManualMode = step.completionMode === "manual";
  const isPractice = isCompleted || isManualMode;

  const completedStatusLabel =
    step.completionMethod === "quiz"
      ? "Quiz passed"
      : step.completionMethod === "override"
        ? "Quiz skipped"
        : "Step marked complete";

  return (
    <section
      aria-labelledby={headingId}
      className={cn(!hideBorderTop && "border-rule border-t pt-5", className)}
    >
      <h2 className="text-ink text-base font-semibold tracking-[-0.01em]" id={headingId}>
        {isManualMode ? "Completion" : "Quiz"}
      </h2>

      {isLocked ? (
        <p className="text-graphite mt-2 text-sm text-pretty">
          {isManualMode
            ? "Complete earlier Steps in sequence to unlock completion for this Step."
            : "Complete earlier Steps in sequence to unlock this Step’s Quiz and completion."}
        </p>
      ) : isCompleted ? (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            <span className="text-accent inline-flex items-center gap-1.5 font-medium">
              <svg
                aria-hidden="true"
                className="size-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.6}
                viewBox="0 0 24 24"
              >
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              {completedStatusLabel}
            </span>
            {step.completedAt ? (
              <span className="text-pencil font-mono text-xs font-medium tracking-normal tabular-nums">
                {formatDoneDate(step.completedAt, DEFAULT_TIME_ZONE)}
              </span>
            ) : null}
          </div>

          <p className="text-graphite text-sm text-pretty">
            {isStickyQuiz
              ? "Quiz Completions stay saved and cannot be unticked. Take a Practice Quiz anytime; practice attempts never change your Completion or XP."
              : "Marked complete. You can undo this completion without affecting later Steps, or take an optional Practice Quiz."}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              className="max-md:w-full"
              onClick={() => {
                setSubmitted(false);
                setSelectedOption(null);
                onQuizOpenChange(true);
              }}
              type="button"
              variant="go"
            >
              Practice Quiz
            </Button>
            {!isStickyQuiz ? (
              <Button className="max-md:w-full" onClick={onUntick} type="button" variant="line">
                Undo completion
              </Button>
            ) : null}
          </div>
        </div>
      ) : isManualMode ? (
        <div className="mt-2 space-y-4">
          <p className="text-graphite text-sm text-pretty">
            Hands-on deliverable. Mark this Step complete once you finish the work, or test yourself
            with an optional Practice Quiz.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className="max-md:w-full"
              onClick={() => {
                onComplete();
              }}
              type="button"
              variant="go"
            >
              Mark complete
            </Button>
            <Button
              className="max-md:w-full"
              onClick={() => {
                setSubmitted(false);
                setSelectedOption(null);
                onQuizOpenChange(true);
              }}
              type="button"
              variant="line"
            >
              Practice Quiz
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2 space-y-4">
          <p className="text-graphite text-sm text-pretty">
            Score 80% or higher to complete this Step and unlock the next one, or skip if you
            already know this topic.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className="max-md:w-full"
              onClick={() => {
                setSubmitted(false);
                setSelectedOption(null);
                onQuizOpenChange(true);
              }}
              type="button"
              variant="go"
            >
              Take Quiz
            </Button>
            <Button
              className="max-md:w-full"
              onClick={() => {
                setSkipDialogOpen(true);
              }}
              type="button"
              variant="line"
            >
              Skip
            </Button>
          </div>
        </div>
      )}

      <AlertDialog onOpenChange={setSkipDialogOpen} open={skipDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Skip this Quiz?</AlertDialogTitle>
            <AlertDialogDescription>
              {`This marks “${step.title}” complete without taking the Quiz and unlocks the next Step. You can undo this completion or take a Practice Quiz anytime.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setSkipDialogOpen(false);
                onComplete({ override: true });
              }}
            >
              Skip &amp; complete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog onOpenChange={onQuizOpenChange} open={quizOpen}>
        <DialogContent closeLabel="Close Quiz" variant="sheet">
          <DialogHeader>
            <DialogTitle>{isPractice ? "Practice Quiz" : "Step Quiz"}</DialogTitle>
            <DialogDescription>{step.title}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-1 flex-col justify-between pt-5">
            <div className="space-y-4">
              <p className="text-pencil font-mono text-xs tabular-nums">
                Question 1 of 4 · Prototype Preview
              </p>
              <p className="text-ink text-base font-medium text-pretty">
                Why can’t a dynamic column name in an ORDER BY clause be safely bound using a
                standard SQL parameter placeholder like $1?
              </p>
              <div className="space-y-2.5">
                {[
                  "Parameter placeholders only bind literal values after the SQL AST is compiled.",
                  "Drivers reject string parameters longer than 32 characters in ORDER BY.",
                  "PostgreSQL automatically escapes column names with single quotes.",
                  "Prepared statements only support SELECT * queries.",
                ].map((opt, idx) => {
                  const active = selectedOption === idx;
                  return (
                    <button
                      className={cn(
                        "flex min-h-[var(--hit)] w-full cursor-pointer items-center gap-3 rounded-md border px-4 py-3 text-left text-sm transition-colors duration-[var(--t-press)]",
                        active
                          ? "border-accent bg-accent-wash text-ink"
                          : "border-rule bg-paper text-ink hover:border-rule-strong hover:bg-paper-2",
                      )}
                      key={opt}
                      onClick={() => {
                        setSelectedOption(idx);
                      }}
                      type="button"
                    >
                      <span className="text-pencil font-mono text-xs tabular-nums">{idx + 1}.</span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {submitted ? (
                <div className="border-rule bg-accent-wash rounded-md border px-4 py-3 text-sm">
                  <p className="text-accent font-medium">
                    {selectedOption === 0 ? "Correct (100%)" : "Review: Option 1 is correct"}
                  </p>
                  <p className="text-graphite mt-1 text-xs">
                    The database compiles the SQL syntax tree first; identifiers must be validated
                    against an allowlist.
                  </p>
                </div>
              ) : null}
            </div>

            <div className="border-rule mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <Button
                onClick={() => {
                  onQuizOpenChange(false);
                }}
                type="button"
                variant="line"
              >
                Close
              </Button>
              <Button
                disabled={selectedOption === null}
                onClick={() => {
                  setSubmitted(true);
                  if (selectedOption === 0 && !isCompleted && !isManualMode) {
                    onComplete();
                  }
                }}
                type="button"
                variant="go"
              >
                {submitted ? "Submitted" : "Submit prototype answer"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

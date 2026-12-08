// THROWAWAY PROTOTYPE (#95): Variant A — Companion Rail Switcher.
// Desktop (>=1120px) keeps a persistent 2-column split where the right sticky rail switches
// between Tutor and Notes. Mobile/tablet (<1120px) uses 4 sub-tabs: Study | Tutor | Notes | Quiz.

import { m } from "motion/react";
import * as React from "react";
import type {
  PrototypeGuideState,
  PrototypeTutorMessage,
} from "@/features/progress/ui/prototype/step-workspace-prototype-data";
import {
  PrototypeBreadcrumb,
  PrototypeNotesPanel,
  PrototypeQuizBlock,
  PrototypeResourcesList,
  PrototypeStudyGuideBlock,
  PrototypeTutorPanel,
} from "@/features/progress/ui/prototype/step-workspace-prototype-shared";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Disclosure } from "@/shared/ui/disclosure";
import { MarkdownContent } from "@/shared/ui/markdown-content";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface StepWorkspaceVariantProps {
  detail: StepDetailView;
  guideState: PrototypeGuideState;
  studyGuideMarkdown: string;
  streamedGuideMarkdown: string;
  studyGuideGeneratedAt: string | null;
  selfCheckPrompts: readonly string[];
  tutorMessages: readonly PrototypeTutorMessage[];
  isTutorStreaming: boolean;
  tutorStreamingReply: string | null;
  tutorStarterChips: readonly string[];
  tutorComposerValue: string;
  noteMarkdown: string;
  noteSaveStatus: "idle" | "saving" | "saved";
  hasNoteAppendedIndicator: boolean;
  quizOpen: boolean;
  onPrevStep?: () => void;
  onNextStep?: () => void;
  onGenerateGuide: () => void;
  onRegenerateGuide: () => void;
  onCancelGuideStream: () => void;
  onTutorComposerChange: (value: string) => void;
  onSendTutorMessage: (text: string) => void;
  onResetTutor: () => void;
  onAppendToNotes: (content: string) => void;
  onNoteChange: (value: string) => void;
  onAddResource: (title: string, url: string) => void;
  onRemoveResource: (id: string) => void;
  onComplete: (options?: { override?: boolean }) => void;
  onUntick: () => void;
  onQuizOpenChange: (open: boolean) => void;
}

type RailMode = "tutor" | "notes";
type MobileTab = "study" | "tutor" | "notes" | "quiz";

export function VariantA({
  detail,
  guideState,
  studyGuideMarkdown,
  streamedGuideMarkdown,
  studyGuideGeneratedAt,
  selfCheckPrompts,
  tutorMessages,
  isTutorStreaming,
  tutorStreamingReply,
  tutorStarterChips,
  tutorComposerValue,
  noteMarkdown,
  noteSaveStatus,
  hasNoteAppendedIndicator,
  quizOpen,
  onPrevStep,
  onNextStep,
  onGenerateGuide,
  onRegenerateGuide,
  onCancelGuideStream,
  onTutorComposerChange,
  onSendTutorMessage,
  onResetTutor,
  onAppendToNotes,
  onNoteChange,
  onAddResource,
  onRemoveResource,
  onComplete,
  onUntick,
  onQuizOpenChange,
}: StepWorkspaceVariantProps) {
  const { step } = detail;
  const isCompleted = step.completedAt !== null;
  const isLocked = step.lockState === "locked";
  const isManual = step.completionMode === "manual";

  const [railMode, setRailMode] = React.useState<RailMode>("tutor");
  const [mobileTab, setMobileTab] = React.useState<MobileTab>("study");
  const [resourcesOpen, setResourcesOpen] = React.useState(
    () => !(guideState === "ready" && !isManual),
  );
  const railTabId = React.useId();
  const mobileTabId = React.useId();
  const quizSectionRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setResourcesOpen(!(guideState === "ready" && !isManual));
  }, [guideState, isManual, step.id]);

  const mobileTabs: ReadonlyArray<{ id: MobileTab; label: string }> = [
    { id: "study", label: "Study" },
    { id: "tutor", label: tutorMessages.length > 0 ? `Tutor (${tutorMessages.length})` : "Tutor" },
    { id: "notes", label: "Notes" },
    { id: "quiz", label: isManual ? "Complete" : "Quiz" },
  ];

  const handleHandoff = () => {
    if (isLocked) return;
    if (isManual && !isCompleted) {
      onComplete();
    } else {
      onQuizOpenChange(true);
    }
  };

  const handleAskTutorFromGuide = (prompt: string) => {
    setRailMode("tutor");
    setMobileTab("tutor");
    onSendTutorMessage(prompt);
  };

  return (
    <main className="min-w-0 flex-1">
      <PrototypeBreadcrumb
        detail={detail}
        onNextStep={onNextStep}
        onPrevStep={onPrevStep}
        rightSlot={
          !isLocked && !isCompleted ? (
            <Button
              className="hidden sm:inline-flex md:h-7 md:px-2.5 md:text-xs"
              onClick={() => {
                if (isManual) {
                  quizSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                } else {
                  onQuizOpenChange(true);
                }
              }}
              type="button"
              variant="go"
            >
              {isManual ? "Mark complete" : "Take Quiz"}
            </Button>
          ) : null
        }
      />

      <header className="max-w-[var(--column)]">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          {step.title}
        </h1>
        <p className="text-graphite mt-2 text-sm">
          {isCompleted && step.completedAt ? (
            <>
              <span className="text-accent font-medium">
                {step.completionMethod === "quiz"
                  ? "Completed via Quiz"
                  : step.completionMethod === "override"
                    ? "Completed (skipped quiz)"
                    : "Completed"}
              </span>{" "}
              <span className="text-pencil font-mono font-medium tabular-nums">
                {formatDoneDate(step.completedAt, DEFAULT_TIME_ZONE)}
              </span>
            </>
          ) : isLocked ? (
            <span className="text-pencil">Locked Step</span>
          ) : isManual ? (
            <span>Current unlocked Step, Hands-on deliverable</span>
          ) : (
            <span>Current unlocked Step, Quiz check</span>
          )}
        </p>

        {isLocked ? (
          <div className="border-rule mt-4 border-y py-3">
            <p className="text-graphite text-sm text-pretty">
              Locked until you complete earlier Steps in order. You can read the Study Brief and
              Resources ahead of time.
            </p>
          </div>
        ) : null}
      </header>

      {/* Mobile / Tablet 4-tab switcher */}
      <div
        aria-label="Step sections"
        className="border-rule wide:hidden mt-5 flex items-center gap-5 overflow-x-auto border-b"
        role="tablist"
      >
        {mobileTabs.map((tab) => {
          const selected = mobileTab === tab.id;
          return (
            <button
              aria-selected={selected}
              className={cn(
                "relative flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent pb-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[36px]",
                selected ? "text-ink" : "text-graphite hover:text-ink",
              )}
              key={tab.id}
              onClick={() => {
                setMobileTab(tab.id);
              }}
              role="tab"
              type="button"
            >
              <span>{tab.label}</span>
              {tab.id === "notes" && hasNoteAppendedIndicator ? (
                <span aria-hidden="true" className="bg-accent size-1.5 rounded-full" />
              ) : null}
              {selected ? (
                <m.span
                  aria-hidden="true"
                  className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
                  layoutId={`proto-a-mobile-${mobileTabId}`}
                  transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Desktop 2-column split desk + Mobile active panel */}
      <div className="wide:grid-cols-[minmax(0,var(--column))_minmax(320px,380px)] wide:items-start mt-6 grid grid-cols-1 gap-8 xl:gap-12">
        {/* Left Reading Column */}
        <div className="min-w-0">
          <div className={cn(mobileTab !== "study" && "max-wide:hidden")}>
            <section className="border-ink border-t pt-5">
              <h2 className="text-ink mb-3 text-base font-semibold tracking-[-0.01em]">
                Study Brief
              </h2>
              <MarkdownContent content={step.studyBriefMarkdown} />
            </section>

            <PrototypeStudyGuideBlock
              className="mt-8"
              completionMode={step.completionMode}
              generatedAt={studyGuideGeneratedAt}
              guideState={guideState}
              isCompleted={isCompleted}
              isLocked={isLocked}
              markdown={studyGuideMarkdown}
              onAskTutorPrompt={handleAskTutorFromGuide}
              onCancelStream={onCancelGuideStream}
              onGenerate={onGenerateGuide}
              onHandoffAction={handleHandoff}
              onRegenerate={onRegenerateGuide}
              selfCheckPrompts={selfCheckPrompts}
              streamedMarkdown={streamedGuideMarkdown}
            />

            <section className="border-rule mt-8 border-t pt-3">
              <Disclosure
                onOpenChange={setResourcesOpen}
                open={resourcesOpen}
                trigger={(open) => (
                  <span className="flex w-full items-center justify-between gap-3 py-1">
                    <span className="text-ink text-base font-semibold tracking-[-0.01em]">
                      Resources{" "}
                      <span className="text-pencil font-mono text-xs font-medium tabular-nums">
                        ({step.resources.length})
                      </span>
                    </span>
                    <svg
                      aria-hidden="true"
                      className={cn(
                        "text-graphite size-4 shrink-0 transition-transform duration-[var(--t-ui)] ease-out motion-reduce:transition-none",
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
                  </span>
                )}
                triggerClassName="w-full justify-between"
              >
                <div className="pt-2 pb-1">
                  <PrototypeResourcesList
                    hideHeading
                    onAddResource={onAddResource}
                    onRemoveResource={onRemoveResource}
                    resources={step.resources}
                  />
                </div>
              </Disclosure>
            </section>
          </div>

          <div
            className={cn(
              "max-wide:[&>section:first-child]:mt-0 max-wide:[&>section:first-child]:border-t-0 max-wide:[&>section:first-child]:pt-0 mt-8",
              mobileTab !== "quiz" && "max-wide:hidden",
            )}
            ref={quizSectionRef}
          >
            <PrototypeQuizBlock
              detail={detail}
              onComplete={onComplete}
              onQuizOpenChange={onQuizOpenChange}
              onUntick={onUntick}
              quizOpen={quizOpen}
            />
          </div>
        </div>

        {/* Right Sticky Companion Rail (Tutor <-> Notes on desktop; selected tab on mobile) */}
        <aside
          aria-label="Step companion"
          className={cn(
            "wide:sticky wide:top-[49px] wide:flex wide:h-[calc(100dvh-49px)] wide:flex-col wide:border-l wide:border-rule wide:pl-6 wide:pt-2 wide:pb-4 min-w-0",
            mobileTab !== "tutor" && mobileTab !== "notes" && "max-wide:hidden",
          )}
        >
          {/* Desktop rail mode switcher */}
          <div className="border-rule wide:flex hidden shrink-0 items-center justify-between gap-3 border-b">
            <div className="-mb-px flex items-center gap-5" role="tablist">
              {(
                [
                  { id: "tutor", label: "Tutor" },
                  { id: "notes", label: "Notes" },
                ] as const
              ).map((mode) => {
                const active = railMode === mode.id;
                return (
                  <button
                    aria-selected={active}
                    className={cn(
                      "relative inline-flex h-10 cursor-pointer items-center gap-1.5 border-0 bg-transparent text-sm font-medium transition-colors duration-[var(--t-press)] ease-out",
                      active ? "text-ink" : "text-graphite hover:text-ink",
                    )}
                    key={mode.id}
                    onClick={() => {
                      setRailMode(mode.id);
                    }}
                    role="tab"
                    type="button"
                  >
                    <span>{mode.label}</span>
                    {mode.id === "tutor" && tutorMessages.length > 0 ? (
                      <span className="text-pencil font-mono text-xs tabular-nums">
                        {tutorMessages.length}
                      </span>
                    ) : null}
                    {mode.id === "notes" &&
                    (noteMarkdown.trim().length > 0 || hasNoteAppendedIndicator) ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          hasNoteAppendedIndicator ? "bg-accent" : "bg-rule-strong",
                        )}
                      />
                    ) : null}
                    {active ? (
                      <m.span
                        aria-hidden="true"
                        className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
                        layoutId={`proto-a-rail-${railTabId}`}
                        transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {railMode === "tutor" && tutorMessages.length > 0 && !isLocked ? (
              <button
                className="text-pencil hover:text-ink cursor-pointer border-0 bg-transparent p-0 text-xs font-medium underline-offset-4 hover:underline"
                disabled={isTutorStreaming}
                onClick={onResetTutor}
                type="button"
              >
                Reset
              </button>
            ) : null}
          </div>

          {/* Rail / mobile body */}
          <div className="flex min-h-0 flex-1 flex-col pt-3 max-wide:pt-0">
            <div
              className={cn(
                "min-h-0 flex-1 flex-col",
                railMode === "tutor" ? "wide:flex" : "wide:hidden",
                mobileTab === "tutor" ? "max-wide:flex max-wide:min-h-[65dvh]" : "max-wide:hidden",
              )}
            >
              <PrototypeTutorPanel
                composerValue={tutorComposerValue}
                hideHeader
                isLocked={isLocked}
                isStreaming={isTutorStreaming}
                messages={tutorMessages}
                onAppendToNotes={onAppendToNotes}
                onComposerChange={onTutorComposerChange}
                onReset={onResetTutor}
                onSendMessage={onSendTutorMessage}
                starterChips={tutorStarterChips}
                streamingReply={tutorStreamingReply}
              />
            </div>

            <div
              className={cn(
                "min-h-0 flex-1 flex-col",
                railMode === "notes" ? "wide:flex" : "wide:hidden",
                mobileTab === "notes" ? "max-wide:flex" : "max-wide:hidden",
              )}
            >
              <PrototypeNotesPanel
                hideHeading
                onChange={onNoteChange}
                saveStatus={noteSaveStatus}
                value={noteMarkdown}
                variant="rail"
              />
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

// THROWAWAY PROTOTYPE (#95): Variant C — Collapsible Studio Dock.
// Single-column centered reader by default (`max-w-[680px]`) with an inline completion action
// row above the fold and an H2 jump strip inside the Study Guide. Opening Tutor, Notes, or
// Split (1280px+) docks a non-modal side panel without any scrim.

import { m } from "motion/react";
import * as React from "react";
import {
  PrototypeBreadcrumb,
  PrototypeNotesPanel,
  PrototypeQuizBlock,
  PrototypeResourcesList,
  PrototypeStudyGuideBlock,
  PrototypeTutorPanel,
} from "@/features/progress/ui/prototype/step-workspace-prototype-shared";
import type { StepWorkspaceVariantProps } from "@/features/progress/ui/prototype/variant-a-companion-rail";
import { DEFAULT_TIME_ZONE, formatDoneDate } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { MarkdownContent } from "@/shared/ui/markdown-content";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

type DockMode = "closed" | "tutor" | "notes" | "split";
type MobileMode = "read" | "tutor" | "notes";

export function VariantC({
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

  const [dockMode, setDockMode] = React.useState<DockMode>("tutor");
  const [mobileMode, setMobileMode] = React.useState<MobileMode>("read");
  const mobileTabId = React.useId();
  const quizSectionRef = React.useRef<HTMLDivElement | null>(null);

  const toggleDock = (target: Exclude<DockMode, "closed">) => {
    setDockMode((current) => (current === target ? "closed" : target));
  };

  const handleHandoff = () => {
    if (isLocked) return;
    if (isManual && !isCompleted) {
      onComplete();
    } else {
      onQuizOpenChange(true);
    }
  };

  const handleAskTutorFromGuide = (prompt: string) => {
    setDockMode((prev) => (prev === "split" ? "split" : "tutor"));
    setMobileMode("tutor");
    onSendTutorMessage(prompt);
  };

  const dockOpen = dockMode !== "closed";

  return (
    <main className="min-w-0 flex-1">
      <PrototypeBreadcrumb
        detail={detail}
        onNextStep={onNextStep}
        onPrevStep={onPrevStep}
        rightSlot={
          <fieldset
            aria-label="Workspace dock"
            className="border-rule bg-paper-2 wide:inline-flex m-0 hidden items-center rounded-md border p-0.5"
          >
            <button
              aria-pressed={dockMode === "tutor"}
              className={cn(
                "inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] border-0 px-2.5 text-xs font-medium transition-colors duration-[var(--t-press)]",
                dockMode === "tutor"
                  ? "bg-paper text-ink shadow-none"
                  : "text-graphite hover:text-ink bg-transparent",
              )}
              onClick={() => {
                toggleDock("tutor");
              }}
              type="button"
            >
              <span>Tutor</span>
              {tutorMessages.length > 0 ? (
                <span className="text-pencil font-mono text-[11px] tabular-nums">
                  {tutorMessages.length}
                </span>
              ) : null}
            </button>

            <button
              aria-pressed={dockMode === "notes"}
              className={cn(
                "inline-flex h-6 cursor-pointer items-center gap-1 rounded-[4px] border-0 px-2.5 text-xs font-medium transition-colors duration-[var(--t-press)]",
                dockMode === "notes"
                  ? "bg-paper text-ink"
                  : "text-graphite hover:text-ink bg-transparent",
              )}
              onClick={() => {
                toggleDock("notes");
              }}
              type="button"
            >
              <span>Notes</span>
              {hasNoteAppendedIndicator ? (
                <span aria-hidden="true" className="bg-accent size-1.5 rounded-full" />
              ) : null}
            </button>

            <button
              aria-pressed={dockMode === "split"}
              className={cn(
                "hidden h-6 cursor-pointer items-center rounded-[4px] border-0 px-2.5 text-xs font-medium transition-colors duration-[var(--t-press)] xl:inline-flex",
                dockMode === "split"
                  ? "bg-paper text-ink"
                  : "text-graphite hover:text-ink bg-transparent",
              )}
              onClick={() => {
                toggleDock("split");
              }}
              type="button"
            >
              Split
            </button>
          </fieldset>
        }
      />

      {/* Mobile 3-way segmented switcher: Read | Tutor | Notes */}
      <div
        aria-label="Step workspace view"
        className="border-rule wide:hidden -mt-1 mb-5 flex items-center gap-6 border-b"
        role="tablist"
      >
        {(
          [
            { id: "read", label: "Read" },
            {
              id: "tutor",
              label: tutorMessages.length > 0 ? `Tutor (${tutorMessages.length})` : "Tutor",
            },
            { id: "notes", label: "Notes" },
          ] as const
        ).map((tab) => {
          const selected = mobileMode === tab.id;
          return (
            <button
              aria-selected={selected}
              className={cn(
                "relative flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent pb-2.5 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out md:min-h-[36px]",
                selected ? "text-ink" : "text-graphite hover:text-ink",
              )}
              key={tab.id}
              onClick={() => {
                setMobileMode(tab.id);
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
                  layoutId={`proto-c-mobile-${mobileTabId}`}
                  transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Adaptive single-column-to-studio layout */}
      <div
        className={cn(
          "flex flex-col gap-8",
          dockOpen
            ? "wide:flex-row wide:items-start wide:justify-between xl:gap-10"
            : "wide:items-center",
        )}
      >
        {/* Main Reading Column */}
        <div
          className={cn(
            "min-w-0 flex-1",
            dockOpen ? "wide:max-w-[680px]" : "wide:mx-auto wide:w-full wide:max-w-[680px]",
            mobileMode !== "read" && "max-wide:hidden",
          )}
        >
          <header>
            <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
              {step.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-graphite text-sm">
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
                  <span className="text-pencil">Locked until earlier Steps are completed</span>
                ) : isManual ? (
                  <span>Hands-on deliverable · {step.xp} XP</span>
                ) : (
                  <span>Score 80%+ on Quiz to advance · {step.xp} XP</span>
                )}
              </p>

              {/* Inline Completion Action Row above the fold */}
              {!isLocked ? (
                <div className="flex flex-wrap items-center gap-2">
                  {isCompleted ? (
                    <Button
                      className="md:h-8 md:px-3 md:text-xs"
                      onClick={() => {
                        onQuizOpenChange(true);
                      }}
                      type="button"
                      variant="line"
                    >
                      Practice Quiz
                    </Button>
                  ) : isManual ? (
                    <>
                      <Button
                        className="md:h-8 md:px-3 md:text-xs"
                        onClick={() => {
                          onComplete();
                        }}
                        type="button"
                        variant="go"
                      >
                        Mark complete
                      </Button>
                      <Button
                        className="md:h-8 md:px-3 md:text-xs"
                        onClick={() => {
                          onQuizOpenChange(true);
                        }}
                        type="button"
                        variant="line"
                      >
                        Practice Quiz
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        className="md:h-8 md:px-3 md:text-xs"
                        onClick={() => {
                          onQuizOpenChange(true);
                        }}
                        type="button"
                        variant="go"
                      >
                        Take Quiz
                      </Button>
                      <Button
                        className="md:h-8 md:px-3 md:text-xs"
                        onClick={() => {
                          quizSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                        }}
                        type="button"
                        variant="text"
                      >
                        Skip options
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </header>

          {/* Quiet hairline-framed Study Brief */}
          <section className="border-rule mt-5 border-y py-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-ink text-sm font-semibold">Study Brief</h2>
            </div>
            <div className="mt-1.5">
              <MarkdownContent
                className="text-graphite text-sm leading-[20px]"
                content={step.studyBriefMarkdown}
              />
            </div>
          </section>

          {/* Study Guide centerpiece with H2 section jump strip */}
          <PrototypeStudyGuideBlock
            className="mt-6 border-t-0 pt-0"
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
            showSectionJumpStrip
            streamedMarkdown={streamedGuideMarkdown}
          />

          {/* Resources below Guide */}
          <section className="border-rule mt-8 border-t pt-5">
            <PrototypeResourcesList
              onAddResource={onAddResource}
              onRemoveResource={onRemoveResource}
              resources={step.resources}
            />
          </section>

          {/* Full Quiz / Completion section */}
          <div className="mt-8" ref={quizSectionRef}>
            <PrototypeQuizBlock
              detail={detail}
              onComplete={onComplete}
              onQuizOpenChange={onQuizOpenChange}
              onUntick={onUntick}
              quizOpen={quizOpen}
            />
          </div>
        </div>

        {/* Non-modal Docked Right Panel (desktop when open; mobile when Tutor/Notes tab active) */}
        <aside
          aria-label="Studio Dock"
          className={cn(
            "min-w-0",
            dockOpen
              ? "wide:flex wide:w-[380px] wide:shrink-0 wide:sticky wide:top-[49px] wide:h-[calc(100dvh-49px)] wide:flex-col wide:border-l wide:border-rule wide:pl-5 wide:pt-2 wide:pb-4"
              : "wide:hidden",
            mobileMode === "read" && "max-wide:hidden",
          )}
        >
          {dockMode === "split" ? (
            <div className="wide:flex hidden min-h-0 flex-1 flex-col gap-4">
              <div className="flex min-h-0 flex-[3] flex-col">
                <PrototypeTutorPanel
                  composerValue={tutorComposerValue}
                  headerRight={
                    <button
                      className="text-pencil hover:text-ink cursor-pointer border-0 bg-transparent p-0 text-xs font-medium"
                      onClick={() => {
                        setDockMode("closed");
                      }}
                      type="button"
                    >
                      Close
                    </button>
                  }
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
              <div className="border-rule flex min-h-0 flex-[2] flex-col overflow-y-auto border-t pt-3">
                <PrototypeNotesPanel
                  onChange={onNoteChange}
                  saveStatus={noteSaveStatus}
                  value={noteMarkdown}
                  variant="inline"
                />
              </div>
            </div>
          ) : null}

          {/* Single-tool dock (Tutor or Notes) on desktop; active tab on mobile */}
          <div
            className={cn(
              "min-h-0 flex-1 flex-col",
              dockMode === "tutor" ? "wide:flex" : "wide:hidden",
              mobileMode === "tutor" ? "max-wide:flex max-wide:min-h-[65dvh]" : "max-wide:hidden",
            )}
          >
            <PrototypeTutorPanel
              composerValue={tutorComposerValue}
              headerRight={
                <button
                  className="text-pencil hover:text-ink wide:inline hidden cursor-pointer border-0 bg-transparent p-0 text-xs font-medium"
                  onClick={() => {
                    setDockMode("closed");
                  }}
                  type="button"
                >
                  Close
                </button>
              }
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
              dockMode === "notes" ? "wide:flex" : "wide:hidden",
              mobileMode === "notes" ? "max-wide:flex" : "max-wide:hidden",
            )}
          >
            <div className="wide:flex mb-2 hidden items-center justify-between gap-2">
              <span className="text-pencil text-xs">Companion Notes</span>
              <button
                className="text-pencil hover:text-ink cursor-pointer border-0 bg-transparent p-0 text-xs font-medium"
                onClick={() => {
                  setDockMode("closed");
                }}
                type="button"
              >
                Close
              </button>
            </div>
            <PrototypeNotesPanel
              onChange={onNoteChange}
              saveStatus={noteSaveStatus}
              value={noteMarkdown}
              variant="rail"
            />
          </div>
        </aside>
      </div>

      {/* Slim mobile sticky completion bar when reading or chatting (sits right above bottom tabbar) */}
      <div className="border-rule bg-paper wide:hidden fixed inset-x-0 bottom-[var(--tabbar)] z-10 flex items-center justify-between gap-3 border-t px-4 py-2">
        <div className="min-w-0">
          <p className="text-ink truncate text-xs font-medium">
            {isCompleted ? "Step completed" : isLocked ? "Locked Step" : step.title}
          </p>
          <p className="text-pencil font-mono text-[11px] tabular-nums">{step.xp} XP</p>
        </div>
        {!isLocked ? (
          <Button
            className="h-9 px-3.5 text-xs"
            onClick={handleHandoff}
            type="button"
            variant={isCompleted ? "line" : "go"}
          >
            {isCompleted ? "Practice Quiz" : isManual ? "Mark complete" : "Take Quiz"}
          </Button>
        ) : (
          <span className="text-pencil text-xs font-medium">Locked</span>
        )}
      </div>
    </main>
  );
}

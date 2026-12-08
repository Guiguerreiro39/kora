// THROWAWAY PROTOTYPE (#95): Variant B — Calm Reader + Slide-Over Tutor Sheet.
// Preserves the current Step Workspace's dedicated Notes companion rail (desktop) and 3-tab
// mobile structure, while organizing the left column into focused tabs (Guide | Resources | Quiz)
// and opening Tutor on demand inside Kora's native Radix Sheet (with `t` shortcut).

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
import { hasOpenModalDialog, isEditableTarget } from "@/shared/lib/keyboard";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Disclosure } from "@/shared/ui/disclosure";
import { MarkdownContent } from "@/shared/ui/markdown-content";

const KORA_EASE_OUT = [0.22, 1, 0.36, 1] as const;

type DesktopColumnTab = "guide" | "resources" | "quiz";
type MobileTab = "study" | "notes" | "quiz";

export function VariantB({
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

  const [desktopTab, setDesktopTab] = React.useState<DesktopColumnTab>("guide");
  const [mobileTab, setMobileTab] = React.useState<MobileTab>("study");
  const [tutorOpen, setTutorOpen] = React.useState(false);
  const [mobileResourcesOpen, setMobileResourcesOpen] = React.useState(
    () => guideState !== "ready",
  );
  const desktopTabId = React.useId();
  const mobileTabId = React.useId();

  React.useEffect(() => {
    setMobileResourcesOpen(guideState !== "ready");
  }, [guideState, step.id]);

  // `t` shortcut opens the Tutor Sheet when not typing or inside another dialog
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      if (event.key.toLowerCase() !== "t") {
        return;
      }
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) {
        return;
      }
      if (isLocked || hasOpenModalDialog()) {
        return;
      }
      event.preventDefault();
      setTutorOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isLocked]);

  const handleHandoff = () => {
    if (isLocked) return;
    if (isManual && !isCompleted) {
      onComplete();
    } else {
      onQuizOpenChange(true);
    }
  };

  const handleAskTutorFromGuide = (prompt: string) => {
    setTutorOpen(true);
    onSendTutorMessage(prompt);
  };

  const desktopTabs: ReadonlyArray<{ id: DesktopColumnTab; label: string }> = [
    { id: "guide", label: "Study Guide" },
    { id: "resources", label: `Resources (${step.resources.length})` },
    { id: "quiz", label: isManual ? "Completion" : "Quiz" },
  ];

  const mobileTabs: ReadonlyArray<{ id: MobileTab; label: string }> = [
    { id: "study", label: "Study" },
    { id: "notes", label: "Notes" },
    { id: "quiz", label: isManual ? "Complete" : "Quiz" },
  ];

  return (
    <main className="min-w-0 flex-1">
      <PrototypeBreadcrumb
        detail={detail}
        onNextStep={onNextStep}
        onPrevStep={onPrevStep}
        rightSlot={
          <Button
            className="h-8 px-2.5 text-xs md:h-7 md:px-2.5 md:text-xs"
            disabled={isLocked}
            onClick={() => {
              setTutorOpen(true);
            }}
            title={isLocked ? "Unlock this Step to ask the Tutor" : "Open Step Tutor (t)"}
            type="button"
            variant="line"
          >
            <span>
              {tutorMessages.length > 0 ? `Tutor · ${tutorMessages.length}` : "Ask Tutor"}
            </span>
            <kbd className="text-pencil wide:inline hidden font-mono text-[11px]">t</kbd>
          </Button>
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

      {/* Mobile 3-tab bar: Study | Notes | Quiz */}
      <div
        aria-label="Step sections"
        className="border-rule wide:hidden mt-5 flex items-center gap-6 overflow-x-auto border-b"
        role="tablist"
      >
        {mobileTabs.map((tab) => {
          const selected = mobileTab === tab.id;
          return (
            <button
              aria-selected={selected}
              className={cn(
                "relative flex min-h-[var(--hit)] shrink-0 cursor-pointer items-center border-0 bg-transparent pb-2.5 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out motion-reduce:transition-none md:min-h-[36px]",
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
              {selected ? (
                <m.span
                  aria-hidden="true"
                  className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
                  layoutId={`proto-b-mobile-${mobileTabId}`}
                  transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Desktop 640px reading column + 300-360px sticky Notes rail */}
      <div className="wide:grid-cols-[minmax(0,var(--column))_minmax(300px,360px)] wide:items-start mt-6 grid grid-cols-1 gap-8 xl:gap-12">
        <div className="min-w-0">
          {/* Study Brief stays visible as the calm compass above column tabs on Study/Desktop */}
          <div className={cn(mobileTab !== "study" && "max-wide:hidden")}>
            <section className="border-ink border-t pt-5">
              <h2 className="text-ink mb-2.5 text-base font-semibold tracking-[-0.01em]">
                Study Brief
              </h2>
              <MarkdownContent content={step.studyBriefMarkdown} />
            </section>

            {/* Desktop in-column hairline tabs so Guide never buries Resources/Quiz */}
            <div
              aria-label="Study column sections"
              className="border-rule wide:flex mt-6 hidden items-center gap-6 border-b"
              role="tablist"
            >
              {desktopTabs.map((tab) => {
                const selected = desktopTab === tab.id;
                return (
                  <button
                    aria-selected={selected}
                    className={cn(
                      "relative flex h-9 cursor-pointer items-center border-0 bg-transparent pb-2 text-sm font-medium transition-colors duration-[var(--t-press)] ease-out",
                      selected ? "text-ink" : "text-graphite hover:text-ink",
                    )}
                    key={tab.id}
                    onClick={() => {
                      setDesktopTab(tab.id);
                    }}
                    role="tab"
                    type="button"
                  >
                    <span>{tab.label}</span>
                    {selected ? (
                      <m.span
                        aria-hidden="true"
                        className="border-accent pointer-events-none absolute inset-x-0 bottom-0 h-0 border-b-2"
                        layoutId={`proto-b-desktop-${desktopTabId}`}
                        transition={{ duration: 0.2, ease: KORA_EASE_OUT }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Guide panel: desktop when desktopTab === 'guide', mobile when mobileTab === 'study' */}
          <div
            className={cn(
              "wide:mt-5 mt-8",
              desktopTab !== "guide" && "wide:hidden",
              mobileTab !== "study" && "max-wide:hidden",
            )}
          >
            <PrototypeStudyGuideBlock
              className="wide:border-t-0 wide:pt-0"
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
          </div>

          {/* Resources panel: desktop tab OR collapsible inside mobile Study */}
          <div
            className={cn(
              "wide:mt-5 mt-8",
              desktopTab !== "resources" && "wide:hidden",
              mobileTab !== "study" && "max-wide:hidden",
            )}
          >
            <div className="wide:block hidden">
              <PrototypeResourcesList
                hideHeading
                onAddResource={onAddResource}
                onRemoveResource={onRemoveResource}
                resources={step.resources}
              />
            </div>

            <div className="border-rule wide:hidden border-t pt-3">
              <Disclosure
                onOpenChange={setMobileResourcesOpen}
                open={mobileResourcesOpen}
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
                        "text-graphite size-4 shrink-0 transition-transform duration-[var(--t-ui)] ease-out",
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
            </div>
          </div>

          {/* Quiz panel: desktop tab OR mobile Quiz tab */}
          <div
            className={cn(
              "wide:mt-5",
              desktopTab !== "quiz" && "wide:hidden",
              mobileTab !== "quiz" && "max-wide:hidden",
            )}
          >
            <PrototypeQuizBlock
              detail={detail}
              hideBorderTop
              onComplete={onComplete}
              onQuizOpenChange={onQuizOpenChange}
              onUntick={onUntick}
              quizOpen={quizOpen}
            />
          </div>
        </div>

        {/* Dedicated sticky Notes companion rail */}
        <aside
          aria-label="Step Notes"
          className={cn(
            "wide:border-rule wide:sticky wide:top-16 wide:border-l wide:pl-6 min-w-0",
            mobileTab !== "notes" && "max-wide:hidden",
          )}
        >
          <PrototypeNotesPanel
            onChange={onNoteChange}
            saveStatus={noteSaveStatus}
            value={noteMarkdown}
            variant="rail"
          />
        </aside>
      </div>

      {/* On-demand Radix Sheet for Tutor */}
      <Dialog onOpenChange={setTutorOpen} open={tutorOpen}>
        <DialogContent className="max-w-lg" closeLabel="Close Tutor" variant="sheet">
          <DialogHeader>
            <DialogTitle>Step Tutor</DialogTitle>
            <DialogDescription>
              {step.title} · Read-only mentor, isolated from active Quiz questions.
            </DialogDescription>
          </DialogHeader>

          <PrototypeTutorPanel
            className="mt-4"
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
          {tutorMessages.length > 0 && !isLocked ? (
            <div className="mt-2 flex justify-start">
              <button
                className="text-pencil hover:text-ink cursor-pointer border-0 bg-transparent p-0 text-xs font-medium underline-offset-4 hover:underline"
                disabled={isTutorStreaming}
                onClick={onResetTutor}
                type="button"
              >
                Reset conversation
              </button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </main>
  );
}

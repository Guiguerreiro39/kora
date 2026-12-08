// THROWAWAY PROTOTYPE (#95): Interactive state orchestrator for the 3 Step Workspace variants.
// Runs entirely in memory with simulated SSE streaming for Study Guide and Tutor.

import * as React from "react";
import {
  generateStubTutorReply,
  PROTOTYPE_VARIANTS,
  type PrototypeGuideState,
  type PrototypeScenario,
  type PrototypeTutorMessage,
  type PrototypeVariantKey,
  SCENARIO_FIXTURES,
} from "@/features/progress/ui/prototype/step-workspace-prototype-data";
import { VariantA } from "@/features/progress/ui/prototype/variant-a-companion-rail";
import { VariantB } from "@/features/progress/ui/prototype/variant-b-calm-reader-sheet";
import { VariantC } from "@/features/progress/ui/prototype/variant-c-studio-dock";
import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { cn } from "@/shared/lib/utils";
import { PrototypeSwitcher } from "@/shared/ui/prototype-switcher";

export interface StepWorkspacePrototypeProps {
  variant: PrototypeVariantKey;
  onVariantChange: (variant: PrototypeVariantKey) => void;
  /** Optional real Step detail when mounted on `/paths/$pathId/steps/$stepId?variant=A|B|C` (Sub-shape A). */
  realStepDetail?: StepDetailView;
  onNavigateRealStep?: (stepId: string) => void;
}

const SCENARIO_ORDER: readonly PrototypeScenario[] = ["quiz", "manual", "locked", "completed"];

function getInitialTheme(): "light" | "dark" {
  if (typeof document === "undefined") {
    return "light";
  }
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") {
    return attr;
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyThemeAttribute(theme: "light" | "dark") {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.setAttribute("data-theme", theme);
}

export function StepWorkspacePrototype({
  variant,
  onVariantChange,
  realStepDetail,
  onNavigateRealStep,
}: StepWorkspacePrototypeProps) {
  const [scenario, setScenario] = React.useState<PrototypeScenario>("quiz");
  const [useRealDetail, setUseRealDetail] = React.useState<boolean>(() => Boolean(realStepDetail));
  const [theme, setTheme] = React.useState<"light" | "dark">(() => getInitialTheme());

  const fixture = SCENARIO_FIXTURES[scenario];

  // Local mutable overrides for the current scenario / real step
  const [guideState, setGuideState] = React.useState<PrototypeGuideState>("ready");
  const [streamedGuideMarkdown, setStreamedGuideMarkdown] = React.useState<string>("");
  const [tutorMessages, setTutorMessages] = React.useState<PrototypeTutorMessage[]>(() => [
    ...fixture.initialTutorMessages,
  ]);
  const [isTutorStreaming, setIsTutorStreaming] = React.useState(false);
  const [tutorStreamingReply, setTutorStreamingReply] = React.useState<string | null>(null);
  const [tutorComposerValue, setTutorComposerValue] = React.useState("");
  const [noteMarkdown, setNoteMarkdown] = React.useState(fixture.initialNoteMarkdown);
  const [noteSaveStatus, setNoteSaveStatus] = React.useState<"idle" | "saving" | "saved">("idle");
  const [hasNoteAppendedIndicator, setHasNoteAppendedIndicator] = React.useState(false);
  const [resources, setResources] = React.useState<ResourceView[]>(() => [
    ...fixture.detail.step.resources,
  ]);
  const [completionOverride, setCompletionOverride] = React.useState<{
    completedAt: string | null;
    completionMethod: StepDetailView["step"]["completionMethod"];
  } | null>(null);
  const [quizOpen, setQuizOpen] = React.useState(false);

  const guideTimerRef = React.useRef<number | null>(null);
  const tutorTimerRef = React.useRef<number | null>(null);
  const noteSaveTimerRef = React.useRef<number | null>(null);

  const clearGuideTimer = React.useCallback(() => {
    if (guideTimerRef.current !== null) {
      window.clearInterval(guideTimerRef.current);
      guideTimerRef.current = null;
    }
  }, []);

  const clearTutorTimer = React.useCallback(() => {
    if (tutorTimerRef.current !== null) {
      window.clearInterval(tutorTimerRef.current);
      tutorTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      clearGuideTimer();
      clearTutorTimer();
      if (noteSaveTimerRef.current !== null) {
        window.clearTimeout(noteSaveTimerRef.current);
      }
    };
  }, [clearGuideTimer, clearTutorTimer]);

  const baseDetail: StepDetailView = React.useMemo(() => {
    if (useRealDetail && realStepDetail) {
      return realStepDetail;
    }
    return fixture.detail;
  }, [fixture.detail, realStepDetail, useRealDetail]);

  const activeDetail: StepDetailView = React.useMemo(() => {
    const step = {
      ...baseDetail.step,
      resources,
      completedAt:
        completionOverride !== null ? completionOverride.completedAt : baseDetail.step.completedAt,
      completionMethod:
        completionOverride !== null
          ? completionOverride.completionMethod
          : baseDetail.step.completionMethod,
    };
    return {
      ...baseDetail,
      step,
    };
  }, [baseDetail, completionOverride, resources]);

  const activeGuideMarkdown = React.useMemo(() => {
    if (useRealDetail && realStepDetail) {
      const modeFixture =
        realStepDetail.step.completionMode === "manual"
          ? SCENARIO_FIXTURES.manual
          : SCENARIO_FIXTURES.quiz;
      return modeFixture.studyGuideMarkdown;
    }
    return fixture.studyGuideMarkdown;
  }, [fixture.studyGuideMarkdown, realStepDetail, useRealDetail]);

  const activeSelfCheckPrompts = React.useMemo(() => {
    if (useRealDetail && realStepDetail) {
      return realStepDetail.step.completionMode === "manual"
        ? []
        : SCENARIO_FIXTURES.quiz.selfCheckPrompts;
    }
    return fixture.selfCheckPrompts;
  }, [fixture.selfCheckPrompts, realStepDetail, useRealDetail]);

  const activeStarterChips = React.useMemo(() => {
    if (useRealDetail && realStepDetail) {
      return realStepDetail.step.completionMode === "manual"
        ? SCENARIO_FIXTURES.manual.starterChips
        : SCENARIO_FIXTURES.quiz.starterChips;
    }
    return fixture.starterChips;
  }, [fixture.starterChips, realStepDetail, useRealDetail]);

  const resetForScenario = React.useCallback(
    (nextScenario: PrototypeScenario, realMode = false) => {
      clearGuideTimer();
      clearTutorTimer();
      setScenario(nextScenario);
      setUseRealDetail(realMode);
      const nextFixture = SCENARIO_FIXTURES[nextScenario];
      const nextDetail = realMode && realStepDetail ? realStepDetail : nextFixture.detail;
      setGuideState(nextDetail.step.lockState === "locked" ? "empty" : "ready");
      setStreamedGuideMarkdown("");
      setTutorMessages(realMode ? [] : [...nextFixture.initialTutorMessages]);
      setIsTutorStreaming(false);
      setTutorStreamingReply(null);
      setTutorComposerValue("");
      setNoteMarkdown(realMode ? "" : nextFixture.initialNoteMarkdown);
      setNoteSaveStatus("idle");
      setHasNoteAppendedIndicator(false);
      setResources([...nextDetail.step.resources]);
      setCompletionOverride(null);
      setQuizOpen(false);
    },
    [clearGuideTimer, clearTutorTimer, realStepDetail],
  );

  const startGuideStream = React.useCallback(() => {
    clearGuideTimer();
    setGuideState("streaming");
    setStreamedGuideMarkdown("");
    const full = activeGuideMarkdown;
    let cursor = 0;
    const stepSize = Math.max(24, Math.ceil(full.length / 28));

    guideTimerRef.current = window.setInterval(() => {
      cursor = Math.min(full.length, cursor + stepSize);
      setStreamedGuideMarkdown(full.slice(0, cursor));
      if (cursor >= full.length) {
        clearGuideTimer();
        setGuideState("ready");
      }
    }, 45);
  }, [activeGuideMarkdown, clearGuideTimer]);

  const cancelGuideStream = React.useCallback(() => {
    clearGuideTimer();
    setGuideState("empty");
    setStreamedGuideMarkdown("");
  }, [clearGuideTimer]);

  const handleSendTutorMessage = React.useCallback(
    (text: string) => {
      if (!text.trim() || activeDetail.step.lockState === "locked" || isTutorStreaming) {
        return;
      }
      clearTutorTimer();
      const userMsg: PrototypeTutorMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: text.trim(),
        createdAt: new Date().toISOString(),
      };
      setTutorMessages((prev) => [...prev, userMsg]);
      setTutorComposerValue("");
      setIsTutorStreaming(true);
      setTutorStreamingReply(null);

      const reply = generateStubTutorReply(text, activeDetail.step.title);
      let cursor = 0;
      let ticks = 0;
      const chunkSize = Math.max(16, Math.ceil(reply.length / 22));

      tutorTimerRef.current = window.setInterval(() => {
        ticks += 1;
        // Brief thinking dots pause for first ~300ms
        if (ticks < 6) {
          return;
        }
        cursor = Math.min(reply.length, cursor + chunkSize);
        setTutorStreamingReply(reply.slice(0, cursor));
        if (cursor >= reply.length) {
          clearTutorTimer();
          setIsTutorStreaming(false);
          setTutorStreamingReply(null);
          setTutorMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: "assistant",
              content: reply,
              createdAt: new Date().toISOString(),
            },
          ]);
        }
      }, 50);
    },
    [activeDetail.step.lockState, activeDetail.step.title, clearTutorTimer, isTutorStreaming],
  );

  const handleResetTutor = React.useCallback(() => {
    clearTutorTimer();
    setIsTutorStreaming(false);
    setTutorStreamingReply(null);
    setTutorMessages([]);
  }, [clearTutorTimer]);

  const handleNoteChange = React.useCallback((next: string) => {
    setNoteMarkdown(next);
    setNoteSaveStatus("saving");
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
    }
    noteSaveTimerRef.current = window.setTimeout(() => {
      setNoteSaveStatus("saved");
    }, 450);
  }, []);

  const handleAppendToNotes = React.useCallback(
    (content: string) => {
      const excerpt = content
        .split("\n")
        .slice(0, 4)
        .map((line) => `> ${line}`)
        .join("\n");
      const next = noteMarkdown.trim()
        ? `${noteMarkdown.trimEnd()}\n\n### From Tutor\n\n${excerpt}`
        : `### From Tutor\n\n${excerpt}`;
      handleNoteChange(next);
      setHasNoteAppendedIndicator(true);
      window.setTimeout(() => {
        setHasNoteAppendedIndicator(false);
      }, 3500);
    },
    [handleNoteChange, noteMarkdown],
  );

  const handleAddResource = React.useCallback((title: string, url: string) => {
    let domain = "example.com";
    try {
      domain = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      domain = "link";
    }
    setResources((prev) => [
      ...prev,
      {
        id: `res-custom-${Date.now()}`,
        orderIndex: prev.length,
        title,
        url,
        kind: "article",
        domain,
        ogImageUrl: null,
      },
    ]);
  }, []);

  const handleRemoveResource = React.useCallback((id: string) => {
    setResources((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleCycleScenario = React.useCallback(
    (delta: -1 | 1) => {
      const idx = SCENARIO_ORDER.indexOf(scenario);
      const next = SCENARIO_ORDER[(idx + delta + SCENARIO_ORDER.length) % SCENARIO_ORDER.length];
      if (next) {
        resetForScenario(next, false);
      }
    },
    [resetForScenario, scenario],
  );

  const prevStep = activeDetail.previousStep;
  const nextStep = activeDetail.nextStep;

  const sharedProps = {
    detail: activeDetail,
    guideState,
    studyGuideMarkdown: activeGuideMarkdown,
    streamedGuideMarkdown: streamedGuideMarkdown,
    studyGuideGeneratedAt: fixture.studyGuideGeneratedAt,
    selfCheckPrompts: activeSelfCheckPrompts,
    tutorMessages,
    isTutorStreaming,
    tutorStreamingReply,
    tutorStarterChips: activeStarterChips,
    tutorComposerValue,
    noteMarkdown,
    noteSaveStatus,
    hasNoteAppendedIndicator,
    quizOpen,
    onPrevStep:
      useRealDetail && onNavigateRealStep && prevStep
        ? () => {
            onNavigateRealStep(prevStep.id);
          }
        : prevStep
          ? () => {
              handleCycleScenario(-1);
            }
          : undefined,
    onNextStep:
      useRealDetail && onNavigateRealStep && nextStep
        ? () => {
            onNavigateRealStep(nextStep.id);
          }
        : nextStep
          ? () => {
              handleCycleScenario(1);
            }
          : undefined,
    onGenerateGuide: startGuideStream,
    onRegenerateGuide: startGuideStream,
    onCancelGuideStream: cancelGuideStream,
    onTutorComposerChange: setTutorComposerValue,
    onSendTutorMessage: handleSendTutorMessage,
    onResetTutor: handleResetTutor,
    onAppendToNotes: handleAppendToNotes,
    onNoteChange: handleNoteChange,
    onAddResource: handleAddResource,
    onRemoveResource: handleRemoveResource,
    onComplete: (options?: { override?: boolean }) => {
      setCompletionOverride({
        completedAt: new Date().toISOString(),
        completionMethod: options?.override
          ? "override"
          : activeDetail.step.completionMode === "manual"
            ? "manual"
            : "quiz",
      });
    },
    onUntick: () => {
      setCompletionOverride({
        completedAt: null,
        completionMethod: null,
      });
    },
    onQuizOpenChange: setQuizOpen,
  };

  const stateControls = (
    <div className="space-y-3 text-xs">
      <div>
        <p className="text-graphite mb-1.5 font-medium">Step scenario</p>
        <div className="flex flex-wrap gap-1.5">
          {realStepDetail ? (
            <button
              className={cn(
                "cursor-pointer rounded-md border px-2.5 py-1 font-medium transition-colors",
                useRealDetail
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:text-ink",
              )}
              onClick={() => {
                resetForScenario(
                  realStepDetail.step.lockState === "locked"
                    ? "locked"
                    : realStepDetail.step.completedAt
                      ? "completed"
                      : realStepDetail.step.completionMode,
                  true,
                );
              }}
              type="button"
            >
              Real Step
            </button>
          ) : null}
          {(
            [
              { id: "quiz", label: "Quiz" },
              { id: "manual", label: "Manual" },
              { id: "locked", label: "Locked" },
              { id: "completed", label: "Done" },
            ] as const
          ).map((item) => {
            const active = !useRealDetail && scenario === item.id;
            return (
              <button
                className={cn(
                  "cursor-pointer rounded-md border px-2.5 py-1 font-medium transition-colors",
                  active
                    ? "border-accent bg-accent-wash text-ink"
                    : "border-rule bg-paper text-graphite hover:text-ink",
                )}
                key={item.id}
                onClick={() => {
                  resetForScenario(item.id, false);
                }}
                type="button"
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-graphite mb-1.5 font-medium">Study Guide</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              className={cn(
                "cursor-pointer rounded-md border px-2 py-1 font-medium",
                guideState === "ready"
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:text-ink",
              )}
              onClick={() => {
                clearGuideTimer();
                setGuideState("ready");
              }}
              type="button"
            >
              Ready
            </button>
            <button
              className={cn(
                "cursor-pointer rounded-md border px-2 py-1 font-medium",
                guideState === "empty"
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:text-ink",
              )}
              onClick={() => {
                clearGuideTimer();
                setGuideState("empty");
              }}
              type="button"
            >
              Empty
            </button>
            <button
              className={cn(
                "cursor-pointer rounded-md border px-2 py-1 font-medium",
                guideState === "streaming"
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:text-ink",
              )}
              disabled={activeDetail.step.lockState === "locked"}
              onClick={startGuideStream}
              type="button"
            >
              Stream
            </button>
          </div>
        </div>

        <div>
          <p className="text-graphite mb-1.5 font-medium">Tutor &amp; Theme</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              className={cn(
                "cursor-pointer rounded-md border px-2 py-1 font-medium",
                tutorMessages.length > 0
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:text-ink",
              )}
              disabled={activeDetail.step.lockState === "locked"}
              onClick={() => {
                clearTutorTimer();
                setIsTutorStreaming(false);
                setTutorStreamingReply(null);
                setTutorMessages(
                  fixture.initialTutorMessages.length > 0
                    ? [...fixture.initialTutorMessages]
                    : [...SCENARIO_FIXTURES.quiz.initialTutorMessages],
                );
              }}
              type="button"
            >
              Thread
            </button>
            <button
              className={cn(
                "cursor-pointer rounded-md border px-2 py-1 font-medium",
                tutorMessages.length === 0
                  ? "border-accent bg-accent-wash text-ink"
                  : "border-rule bg-paper text-graphite hover:text-ink",
              )}
              onClick={handleResetTutor}
              type="button"
            >
              Empty
            </button>
            <button
              className="border-rule bg-paper text-ink hover:border-rule-strong cursor-pointer rounded-md border px-2 py-1 font-medium"
              onClick={() => {
                const next = theme === "light" ? "dark" : "light";
                setTheme(next);
                applyThemeAttribute(next);
              }}
              type="button"
            >
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {variant === "A" && <VariantA {...sharedProps} />}
      {variant === "B" && <VariantB {...sharedProps} />}
      {variant === "C" && <VariantC {...sharedProps} />}

      <PrototypeSwitcher
        className={variant === "C" ? "max-wide:bottom-[calc(var(--tabbar)+64px)]" : undefined}
        controls={stateControls}
        current={variant}
        onChange={(nextKey) => {
          if (nextKey === "A" || nextKey === "B" || nextKey === "C") {
            onVariantChange(nextKey);
          }
        }}
        stateSummary={`${useRealDetail ? "real" : scenario} · guide:${guideState} · tutor:${tutorMessages.length}`}
        variants={PROTOTYPE_VARIANTS}
      />
    </>
  );
}

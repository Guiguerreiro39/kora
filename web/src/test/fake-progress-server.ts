import { HttpResponse, http } from "msw";
import type { ChapterLockState } from "@/shared/api/generated/models/chapterLockState";
import type { ChapterSummaryView } from "@/shared/api/generated/models/chapterSummaryView";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import type { CompletionMethod } from "@/shared/api/generated/models/completionMethod";
import type { CompletionResult } from "@/shared/api/generated/models/completionResult";
import type { CurrentStep } from "@/shared/api/generated/models/currentStep";
import type { DeletePathResult } from "@/shared/api/generated/models/deletePathResult";
import type { HomeClosestBadgeView } from "@/shared/api/generated/models/homeClosestBadgeView";
import type { HomeContinueStudyingView } from "@/shared/api/generated/models/homeContinueStudyingView";
import type { HomeFailedQuizAttentionItem } from "@/shared/api/generated/models/homeFailedQuizAttentionItem";
import type { HomePathSummaryView } from "@/shared/api/generated/models/homePathSummaryView";
import type { HomePendingChapterSummaryAttentionItem } from "@/shared/api/generated/models/homePendingChapterSummaryAttentionItem";
import type { HomeRecentActivityItem } from "@/shared/api/generated/models/homeRecentActivityItem";
import type { HomeView } from "@/shared/api/generated/models/homeView";
import type { PathListView } from "@/shared/api/generated/models/pathListView";
import type { PathNotesView } from "@/shared/api/generated/models/pathNotesView";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { PathStatus } from "@/shared/api/generated/models/pathStatus";
import type { ResourceView } from "@/shared/api/generated/models/resourceView";
import type { StepChapterTransition } from "@/shared/api/generated/models/stepChapterTransition";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import type { StepLockState } from "@/shared/api/generated/models/stepLockState";
import type { StepNavigationLink } from "@/shared/api/generated/models/stepNavigationLink";
import type { StepNote } from "@/shared/api/generated/models/stepNote";
import type { StepTutorMessageView } from "@/shared/api/generated/models/stepTutorMessageView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import type { StreakView } from "@/shared/api/generated/models/streakView";
import {
  badgesForChapters,
  progressFixture,
  zeroStreakFixture,
} from "@/test/fixtures/progress.fixture";
import { honoErrorResponse, server } from "@/test/msw-server";

const BASES = [
  "http://localhost:9999",
  "http://localhost:3000",
  "http://localhost:3001",
  "",
] as const;

export interface FakeCall {
  method: "PUT" | "DELETE" | "POST";
  stepId: string;
  body: Record<string, unknown> | null;
  resourceId?: string;
}

export interface FakePathLifecycleCall {
  method: "PATCH" | "DELETE";
  pathId: string;
  body: { status?: PathStatus } | null;
}

export interface FakeNoteCall {
  stepId: string;
  contentMarkdown: string;
}

export interface FakeChapterSummaryCall {
  method: "GET" | "POST";
  chapterId: string;
  regenerate?: boolean;
}

export interface FakeStudyGuideCall {
  pathId: string;
  stepId: string;
}

export interface FakeTutorCall {
  method: "GET" | "POST" | "DELETE";
  pathId: string;
  stepId: string;
  content?: string;
}

interface StoredCompletion {
  completedAt: string;
  method: CompletionMethod;
}

interface StoredStudyGuide {
  studyGuideMarkdown: string;
  studyGuideGeneratedAt: string;
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Stateful in-memory MSW stand-in for Kora's multi-Path, Step, Resource, Lifecycle, and Completion APIs. */
export function installFakeProgressServer(
  initial: PathProgressView | readonly PathProgressView[] = [progressFixture],
) {
  const initialPaths: PathProgressView[] = (
    Array.isArray(initial) ? [...initial] : [initial as PathProgressView]
  ).map((entry) => ({
    ...entry,
    path: { ...entry.path },
  }));
  const completed = new Map<string, StoredCompletion>();
  const resourcesByStep = new Map<string, ResourceView[]>();
  const stepToPathId = new Map<string, string>();
  const notesByStep = new Map<string, StepNote>();
  const noteCalls: FakeNoteCall[] = [];
  const summariesByChapter = new Map<string, ChapterSummaryView>();
  const summaryCalls: FakeChapterSummaryCall[] = [];
  const studyGuidesByStep = new Map<string, StoredStudyGuide>();
  const studyGuideCalls: FakeStudyGuideCall[] = [];
  const tutorMessagesByStep = new Map<string, StepTutorMessageView[]>();
  const tutorCalls: FakeTutorCall[] = [];
  const failedQuizAttempts: Array<{
    id: string;
    stepId: string;
    scorePercent: number;
    createdAt: string;
  }> = [];
  let failedQuizCounter = 1;
  const latestQuizAttemptByStep = new Map<
    string,
    { scorePercent: number; passed: boolean; attemptedAt: string }
  >();
  let summaryQuotaLimit: number | null = null;
  let summaryQuotaUsed = 0;
  let summaryCounter = 1;
  let guideCounter = 1;
  let tutorMsgCounter = 1;
  let noteFailuresRemaining = 0;
  let resourceCounter = 1;

  for (const pathView of initialPaths) {
    for (const chapter of pathView.chapters) {
      if (chapter.summaryGeneratedAt) {
        summariesByChapter.set(chapter.id, {
          chapterId: chapter.id,
          summaryMarkdown: `## ${chapter.title}\n\nCached revision sheet for **${chapter.title}**.`,
          summaryGeneratedAt: chapter.summaryGeneratedAt,
        });
      }
      for (const step of chapter.steps) {
        stepToPathId.set(step.id, pathView.path.id);
        resourcesByStep.set(
          step.id,
          step.resources.map((res) => ({ ...res })),
        );
        if (step.completedAt) {
          completed.set(step.id, {
            completedAt: step.completedAt,
            method:
              step.completionMethod ?? (step.completionMode === "quiz" ? "override" : "manual"),
          });
        }
      }
    }
  }

  const calls: FakeCall[] = [];
  const lifecycleCalls: FakePathLifecycleCall[] = [];
  const failures: Array<{ method: FakeCall["method"]; stepId?: string }> = [];
  const lifecycleFailures: Array<{ method: FakePathLifecycleCall["method"]; pathId?: string }> = [];
  const gates: Array<{ method: FakeCall["method"]; wait: Promise<void>; afterApply: boolean }> = [];
  let deletedCompletedPath = false;

  const initialStreakTemplate = initialPaths[0]?.streak ?? zeroStreakFixture;

  function baseStreak(): StreakView {
    return initialStreakTemplate;
  }

  function deriveGlobalStreak(): StreakView {
    const base = baseStreak();
    const thisWeek = base.weeks[base.weeks.length - 1];
    if (!thisWeek) return base;

    if (deletedCompletedPath) {
      const timestamps = [...completed.values()].map((entry) => entry.completedAt);
      const weeks = base.weeks.map((week, index) => {
        const start = `${week.weekStart}T00:00:00.000Z`;
        const nextWeek = base.weeks[index + 1];
        const end = nextWeek ? `${nextWeek.weekStart}T00:00:00.000Z` : base.weekClosesAt;
        const counted = timestamps.some((at) => at >= start && at < end);
        return { ...week, counted };
      });
      const thisWeekCounted = weeks[weeks.length - 1]?.counted ?? false;
      let current = 0;
      const startIndex = thisWeekCounted ? weeks.length - 1 : weeks.length - 2;
      for (let i = startIndex; i >= 0 && weeks[i]?.counted; i -= 1) {
        current += 1;
      }
      let longest = 0;
      let run = 0;
      for (const week of weeks) {
        if (week.counted) {
          run += 1;
          if (run > longest) longest = run;
        } else {
          run = 0;
        }
      }
      return {
        ...base,
        current,
        longest,
        thisWeekCounted,
        weeks,
      };
    }

    const thisWeekStart = `${thisWeek.weekStart}T00:00:00.000Z`;
    const countedThisWeek = [...completed.values()].some(
      (entry) => entry.completedAt >= thisWeekStart && entry.completedAt < base.weekClosesAt,
    );
    if (countedThisWeek === base.thisWeekCounted) {
      return {
        ...base,
        weeks: base.weeks.map((week, index) =>
          index === base.weeks.length - 1 ? { ...week, counted: countedThisWeek } : week,
        ),
      };
    }
    const current = countedThisWeek ? base.current + 1 : Math.max(0, base.current - 1);
    return {
      ...base,
      current,
      longest: Math.max(base.longest, current),
      thisWeekCounted: countedThisWeek,
      weeks: base.weeks.map((week, index) =>
        index === base.weeks.length - 1 ? { ...week, counted: countedThisWeek } : week,
      ),
    };
  }

  function computeLearnerTotals() {
    let xp = 0;
    let activePathCount = 0;
    let archivedPathCount = 0;
    for (const pathView of initialPaths) {
      if (pathView.path.status === "active") {
        activePathCount += 1;
      } else {
        archivedPathCount += 1;
      }
      for (const chapter of pathView.chapters) {
        for (const step of chapter.steps) {
          if (completed.has(step.id)) {
            xp += step.xp;
          }
        }
      }
    }
    return { xp, activePathCount, archivedPathCount };
  }

  function computeChapterDepths(chapters: readonly ChapterView[]): Map<string, number> {
    const byId = new Map(chapters.map((ch) => [ch.id, ch]));
    const memo = new Map<string, number>();
    const visiting = new Set<string>();

    const depthOf = (id: string): number => {
      const cached = memo.get(id);
      if (cached !== undefined) return cached;
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const chapter = byId.get(id);
      let maxParent = -1;
      for (const prereqId of chapter?.prerequisiteChapterIds ?? []) {
        if (byId.has(prereqId)) {
          maxParent = Math.max(maxParent, depthOf(prereqId));
        }
      }
      visiting.delete(id);
      const depth = maxParent + 1;
      memo.set(id, depth);
      return depth;
    };

    for (const ch of chapters) {
      depthOf(ch.id);
    }
    return memo;
  }

  function viewFor(pathId: string): PathProgressView | null {
    const template = initialPaths.find((p) => p.path.id === pathId);
    if (!template) return null;

    const depths = computeChapterDepths(template.chapters);
    const completedChapterIds = new Set<string>();
    const chapterStats = new Map<
      string,
      {
        steps: StepView[];
        done: number;
        total: number;
        maxCompletedAtMs: number | null;
        summaryGeneratedAt: string | null;
      }
    >();

    for (const chapter of template.chapters) {
      let maxCompletedAtMs: number | null = null;
      const rawSteps = chapter.steps.map((step) => {
        const entry = completed.get(step.id) ?? null;
        if (entry) {
          const ts = Date.parse(entry.completedAt);
          if (!Number.isNaN(ts) && (maxCompletedAtMs === null || ts > maxCompletedAtMs)) {
            maxCompletedAtMs = ts;
          }
        }
        return {
          ...step,
          resources: (resourcesByStep.get(step.id) ?? []).map((r) => ({ ...r })),
          completedAt: entry?.completedAt ?? null,
          completionMethod: entry?.method ?? null,
        };
      });
      const done = rawSteps.filter((step) => step.completedAt !== null).length;
      const total = rawSteps.length;
      const chapterComplete = total > 0 ? done === total : true;
      if (chapterComplete) {
        completedChapterIds.add(chapter.id);
      }
      const summary = summariesByChapter.get(chapter.id);
      chapterStats.set(chapter.id, {
        steps: rawSteps,
        done,
        total,
        maxCompletedAtMs,
        summaryGeneratedAt: summary?.summaryGeneratedAt ?? chapter.summaryGeneratedAt ?? null,
      });
    }

    const frontierCandidates: Array<{
      chapterId: string;
      stepId: string;
      inChapterMaxCompletedAtMs: number | null;
      prereqMaxCompletedAtMs: number | null;
      depth: number;
      orderIndex: number;
    }> = [];

    const draftChapters = template.chapters.map((chapter) => {
      const stats = chapterStats.get(chapter.id);
      if (!stats) {
        throw new Error(`Missing chapter stats for ${chapter.id}`);
      }
      const chapterLockState: ChapterLockState = chapter.prerequisiteChapterIds.every((pid) =>
        completedChapterIds.has(pid),
      )
        ? "unlocked"
        : "locked";

      let firstIncompleteStepId: string | null = null;
      const hydratedSteps: StepView[] = stats.steps.map((step) => {
        let lockState: StepLockState;
        if (step.completedAt !== null) {
          lockState = "unlocked";
        } else if (chapterLockState === "unlocked" && firstIncompleteStepId === null) {
          firstIncompleteStepId = step.id;
          lockState = "unlocked";
        } else {
          lockState = "locked";
        }
        return {
          ...step,
          lockState,
        };
      });

      if (chapterLockState === "unlocked" && firstIncompleteStepId !== null) {
        let prereqMaxCompletedAtMs: number | null = null;
        for (const prereqId of chapter.prerequisiteChapterIds) {
          const prereqStats = chapterStats.get(prereqId);
          if (
            prereqStats?.maxCompletedAtMs !== null &&
            prereqStats?.maxCompletedAtMs !== undefined
          ) {
            if (
              prereqMaxCompletedAtMs === null ||
              prereqStats.maxCompletedAtMs > prereqMaxCompletedAtMs
            ) {
              prereqMaxCompletedAtMs = prereqStats.maxCompletedAtMs;
            }
          }
        }

        frontierCandidates.push({
          chapterId: chapter.id,
          stepId: firstIncompleteStepId,
          inChapterMaxCompletedAtMs: stats.maxCompletedAtMs,
          prereqMaxCompletedAtMs,
          depth: depths.get(chapter.id) ?? 0,
          orderIndex: chapter.orderIndex,
        });
      }

      return {
        ...chapter,
        steps: hydratedSteps,
        done: stats.done,
        lockState: chapterLockState,
        summaryGeneratedAt: stats.summaryGeneratedAt,
      };
    });

    frontierCandidates.sort((a, b) => {
      if (a.inChapterMaxCompletedAtMs !== b.inChapterMaxCompletedAtMs) {
        if (a.inChapterMaxCompletedAtMs !== null && b.inChapterMaxCompletedAtMs !== null) {
          return b.inChapterMaxCompletedAtMs - a.inChapterMaxCompletedAtMs;
        }
        return a.inChapterMaxCompletedAtMs !== null ? -1 : 1;
      }
      if (a.prereqMaxCompletedAtMs !== b.prereqMaxCompletedAtMs) {
        if (a.prereqMaxCompletedAtMs !== null && b.prereqMaxCompletedAtMs !== null) {
          return b.prereqMaxCompletedAtMs - a.prereqMaxCompletedAtMs;
        }
        return a.prereqMaxCompletedAtMs !== null ? -1 : 1;
      }
      if (a.depth !== b.depth) {
        return a.depth - b.depth;
      }
      if (a.orderIndex !== b.orderIndex) {
        return a.orderIndex - b.orderIndex;
      }
      return a.chapterId.localeCompare(b.chapterId);
    });

    const activeFrontiers: CurrentStep[] = frontierCandidates.map((item) => ({
      chapterId: item.chapterId,
      stepId: item.stepId,
    }));
    const current = activeFrontiers[0] ?? null;

    const hydratedChapters: ChapterView[] = draftChapters.map((chapter) => ({
      ...chapter,
      isCurrent: current !== null && chapter.id === current.chapterId,
    }));
    const allSteps = hydratedChapters.flatMap((chapter) => chapter.steps);

    return {
      ...template,
      chapters: hydratedChapters,
      totals: {
        xp: allSteps.reduce((sum, step) => sum + (step.completedAt ? step.xp : 0), 0),
        xpTotal: allSteps.reduce((sum, step) => sum + step.xp, 0),
        done: allSteps.filter((step) => step.completedAt !== null).length,
        total: allSteps.length,
      },
      learnerTotals: computeLearnerTotals(),
      current,
      activeFrontiers,
      streak: deriveGlobalStreak(),
      badges: badgesForChapters(hydratedChapters),
    };
  }

  function stepDetailFor(pathId: string, stepId: string): StepDetailView | null {
    const pathView = viewFor(pathId);
    if (!pathView) return null;

    const completedChapterIds = new Set(
      pathView.chapters
        .filter((ch) => (ch.total > 0 ? ch.done >= ch.total : true))
        .map((ch) => ch.id),
    );
    const chapterViewById = new Map(pathView.chapters.map((ch) => [ch.id, ch]));
    const dependentsById = new Map<string, ChapterView[]>();
    for (const chapter of pathView.chapters) {
      dependentsById.set(chapter.id, []);
    }
    for (const chapter of pathView.chapters) {
      for (const prereqId of chapter.prerequisiteChapterIds) {
        dependentsById.get(prereqId)?.push(chapter);
      }
    }

    let matchedChapter: ChapterView | null = null;
    let matchedStep: StepView | null = null;
    let matchedStepIndex = -1;

    for (const chapter of pathView.chapters) {
      const idx = chapter.steps.findIndex((step) => step.id === stepId);
      const foundStep = idx >= 0 ? chapter.steps[idx] : undefined;
      if (foundStep) {
        matchedChapter = chapter;
        matchedStep = foundStep;
        matchedStepIndex = idx;
        break;
      }
    }

    if (!matchedChapter || !matchedStep) return null;

    const toNav = (chapter: ChapterView, step: StepView): StepNavigationLink => ({
      id: step.id,
      number: step.number,
      chapterId: chapter.id,
      chapterNumber: chapter.number,
      chapterTitle: chapter.title,
      title: step.title,
    });

    let previousStep: StepNavigationLink | null = null;
    const prevInChapter =
      matchedStepIndex > 0 ? matchedChapter.steps[matchedStepIndex - 1] : undefined;
    if (prevInChapter) {
      previousStep = toNav(matchedChapter, prevInChapter);
    } else if (matchedChapter.prerequisiteChapterIds.length === 1) {
      const solePrereqId = matchedChapter.prerequisiteChapterIds[0];
      const solePrereq = solePrereqId ? chapterViewById.get(solePrereqId) : undefined;
      const lastPrereqStep = solePrereq?.steps.at(-1);
      if (solePrereq && lastPrereqStep) {
        previousStep = toNav(solePrereq, lastPrereqStep);
      }
    }

    const isLastStepInChapter = matchedStepIndex === matchedChapter.steps.length - 1;
    const dependents = dependentsById.get(matchedChapter.id) ?? [];
    const otherPrereqsComplete = (candidate: ChapterView, excludedPrereqId: string) =>
      candidate.prerequisiteChapterIds.every(
        (prereqId) => prereqId === excludedPrereqId || completedChapterIds.has(prereqId),
      );

    let nextStep: StepNavigationLink | null = null;
    const nextInChapter = !isLastStepInChapter
      ? matchedChapter.steps[matchedStepIndex + 1]
      : undefined;
    const soleDependent = dependents.length === 1 ? dependents[0] : undefined;
    if (nextInChapter) {
      nextStep = toNav(matchedChapter, nextInChapter);
    } else if (soleDependent) {
      const firstDependentStep = soleDependent.steps[0];
      if (otherPrereqsComplete(soleDependent, matchedChapter.id) && firstDependentStep) {
        nextStep = toNav(soleDependent, firstDependentStep);
      }
    }

    let chapterTransition: StepChapterTransition | null = null;
    if (isLastStepInChapter && nextStep === null) {
      const collectMissingPrereqs = (deps: readonly ChapterView[]) => {
        const seen = new Set<string>();
        const missing: ChapterView[] = [];
        for (const dep of deps) {
          for (const prereqId of dep.prerequisiteChapterIds) {
            if (
              prereqId === matchedChapter.id ||
              completedChapterIds.has(prereqId) ||
              seen.has(prereqId)
            ) {
              continue;
            }
            seen.add(prereqId);
            const prereqChapter = chapterViewById.get(prereqId);
            if (prereqChapter) {
              missing.push(prereqChapter);
            }
          }
        }
        missing.sort((a, b) => a.number - b.number);
        return missing.map((ch) => ({ id: ch.id, title: ch.title }));
      };

      if (dependents.length >= 2) {
        const readyDependents = dependents.filter((dep) =>
          otherPrereqsComplete(dep, matchedChapter.id),
        );
        if (readyDependents.length > 0) {
          chapterTransition = {
            kind: "fork",
            chapters: readyDependents.map((dep) => ({ id: dep.id, title: dep.title })),
          };
        } else {
          chapterTransition = {
            kind: "waiting_on_prerequisites",
            chapters: collectMissingPrereqs(dependents),
            targetChapters: dependents.map((dep) => ({ id: dep.id, title: dep.title })),
          };
        }
      } else if (soleDependent) {
        chapterTransition = {
          kind: "waiting_on_prerequisites",
          chapters: collectMissingPrereqs([soleDependent]),
          targetChapters: [{ id: soleDependent.id, title: soleDependent.title }],
        };
      } else {
        const otherOpenFrontiers = pathView.activeFrontiers
          .filter((frontier) => frontier.chapterId !== matchedChapter.id)
          .map((frontier) => chapterViewById.get(frontier.chapterId))
          .filter((ch): ch is ChapterView => ch !== undefined);

        if (otherOpenFrontiers.length > 0) {
          chapterTransition = {
            kind: "other_branches_open",
            chapters: otherOpenFrontiers.map((ch) => ({ id: ch.id, title: ch.title })),
          };
        } else {
          const otherIncomplete = pathView.chapters.filter(
            (ch) => ch.id !== matchedChapter.id && ch.done < ch.total,
          );
          if (pathView.totals.done < pathView.totals.total && otherIncomplete.length > 0) {
            chapterTransition = {
              kind: "other_branches_open",
              chapters: otherIncomplete.map((ch) => ({ id: ch.id, title: ch.title })),
            };
          } else {
            chapterTransition = {
              kind: "path_complete",
              chapters: [],
            };
          }
        }
      }
    }

    const storedGuide = studyGuidesByStep.get(matchedStep.id);
    return {
      path: pathView.path,
      chapter: {
        id: matchedChapter.id,
        number: matchedChapter.number,
        totalChapters: pathView.chapters.length,
        title: matchedChapter.title,
        description: matchedChapter.description,
        done: matchedChapter.done,
        total: matchedChapter.total,
        lockState: matchedChapter.lockState,
        prerequisiteChapterIds: matchedChapter.prerequisiteChapterIds,
        prerequisites: matchedChapter.prerequisiteChapterIds
          .map((prereqId) => chapterViewById.get(prereqId))
          .filter((prereq): prereq is ChapterView => prereq !== undefined)
          .map((prereq) => ({
            id: prereq.id,
            title: prereq.title,
            completed: completedChapterIds.has(prereq.id),
          })),
      },
      step: matchedStep,
      studyGuideMarkdown: storedGuide?.studyGuideMarkdown ?? null,
      studyGuideGeneratedAt: storedGuide?.studyGuideGeneratedAt ?? null,
      previousStep,
      nextStep,
      chapterTransition,
    };
  }

  function findChapterContext(chapterId: string) {
    for (const pathView of initialPaths) {
      const chapter = pathView.chapters.find((c) => c.id === chapterId);
      if (chapter) {
        return { pathView, chapter };
      }
    }
    return null;
  }

  function buildFakeChapterSummaryMarkdown(chapterId: string): string {
    const context = findChapterContext(chapterId);
    if (!context) return "";
    const { pathView, chapter } = context;
    const stepLines = chapter.steps.map(
      (step, idx) =>
        `- **Step ${idx + 1}: ${step.title}** — ${step.studyBriefMarkdown.split("\n")[0] ?? ""}`,
    );
    const noteLines = chapter.steps.flatMap((step) => {
      const note = notesByStep.get(step.id);
      const trimmed = note?.contentMarkdown.trim() ?? "";
      return trimmed ? [`- **${step.title}**: ${trimmed}`] : [];
    });

    const sections = [
      `## ${chapter.title}`,
      `Synthesized from ${chapter.steps.length} ${chapter.steps.length === 1 ? "Step" : "Steps"} in **${pathView.path.title}**.`,
      ["### Key Takeaways", ...stepLines].join("\n"),
      ["### Mental Models", `- Connect every Step in **${chapter.title}** before moving on.`].join(
        "\n",
      ),
      ...(noteLines.length > 0 ? [["### From Your Notes", ...noteLines].join("\n")] : []),
      ["### Common Pitfalls", `- Skipping edge cases across **${chapter.title}**.`].join("\n"),
    ];
    return sections.join("\n\n");
  }

  function createSseStreamResponse(frames: Array<{ event: string; data: unknown }>) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) {
          controller.enqueue(
            encoder.encode(`event: ${frame.event}\ndata: ${JSON.stringify(frame.data)}\n\n`),
          );
        }
        controller.close();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
      },
    });
  }

  function pathNotesFor(pathId: string): PathNotesView | null {
    const template = initialPaths.find((p) => p.path.id === pathId);
    if (!template) return null;

    const chapters = template.chapters
      .map((chapter) => ({
        id: chapter.id,
        number: chapter.number,
        orderIndex: chapter.orderIndex,
        title: chapter.title,
        notes: chapter.steps.flatMap((step) => {
          const note = notesByStep.get(step.id);
          return note
            ? [
                {
                  stepId: step.id,
                  stepNumber: step.number,
                  stepOrderIndex: step.orderIndex,
                  stepTitle: step.title,
                  contentMarkdown: note.contentMarkdown,
                  updatedAt: note.updatedAt,
                },
              ]
            : [];
        }),
      }))
      .filter((chapter) => chapter.notes.length > 0);

    return {
      path: { id: template.path.id, title: template.path.title },
      totalNotes: chapters.reduce((sum, chapter) => sum + chapter.notes.length, 0),
      chapters,
    };
  }

  function listView(statusFilter: string | null = "active"): PathListView {
    const effective = statusFilter ?? "active";
    const views = initialPaths
      .map((p) => viewFor(p.path.id))
      .filter((v): v is PathProgressView => v !== null);
    const filtered = effective === "all" ? views : views.filter((v) => v.path.status === effective);

    return {
      paths: filtered.map((v) => {
        const currentStep = v.current
          ? (v.chapters.flatMap((c) => c.steps).find((s) => s.id === v.current?.stepId)?.title ??
            null)
          : null;
        return {
          ...v.path,
          done: v.totals.done,
          total: v.totals.total,
          xp: v.totals.xp,
          xpTotal: v.totals.xpTotal,
          chapterCount: v.chapters.length,
          currentStepTitle: currentStep,
          openBranchCount: v.activeFrontiers.length,
        };
      }),
      totals: computeLearnerTotals(),
      streak: deriveGlobalStreak(),
    };
  }

  function homeView(): HomeView {
    const streak = deriveGlobalStreak();
    const learnerTotals = computeLearnerTotals();
    const thisWeek = streak.weeks[streak.weeks.length - 1];
    const thisWeekStart = thisWeek ? `${thisWeek.weekStart}T00:00:00.000Z` : "";

    const activeViews = initialPaths
      .map((p) => viewFor(p.path.id))
      .filter((v): v is PathProgressView => v !== null && v.path.status === "active");

    let activeStepsDone = 0;
    let activeStepsTotal = 0;
    let activeBadgesEarned = 0;
    let activeBadgesTotal = 0;
    let stepsCompletedThisWeek = 0;

    const maxTs = (current: number, iso: string | null | undefined) => {
      if (!iso) return current;
      const parsed = Date.parse(iso);
      return Number.isNaN(parsed) ? current : Math.max(current, parsed);
    };

    const chapterActivityMs = (chapter: ChapterView): number | null => {
      let best: number | null = null;
      const consider = (iso: string | null | undefined) => {
        if (!iso) return;
        const parsed = Date.parse(iso);
        if (!Number.isNaN(parsed) && (best === null || parsed > best)) {
          best = parsed;
        }
      };
      for (const step of chapter.steps) {
        consider(step.completedAt);
        consider(notesByStep.get(step.id)?.updatedAt);
        consider(studyGuidesByStep.get(step.id)?.studyGuideGeneratedAt);
        const tutorMsgs = tutorMessagesByStep.get(step.id) ?? [];
        for (const msg of tutorMsgs) {
          consider(msg.createdAt);
        }
      }
      return best;
    };

    const derived = activeViews.map((v) => {
      activeStepsDone += v.totals.done;
      activeStepsTotal += v.totals.total;
      activeBadgesTotal += v.badges.length;
      activeBadgesEarned += v.badges.filter((badge) => badge.earnedAt !== null).length;

      let lastActivityMs = Math.max(Date.parse(v.path.createdAt), Date.parse(v.path.updatedAt));
      for (const chapter of v.chapters) {
        lastActivityMs = maxTs(lastActivityMs, chapter.summaryGeneratedAt);
        const chAct = chapterActivityMs(chapter);
        if (chAct !== null && chAct > lastActivityMs) {
          lastActivityMs = chAct;
        }
        for (const step of chapter.steps) {
          if (
            step.completedAt &&
            thisWeekStart &&
            step.completedAt >= thisWeekStart &&
            step.completedAt < streak.weekClosesAt
          ) {
            stepsCompletedThisWeek += 1;
          }
        }
      }

      let preferredFrontier: CurrentStep | null = v.activeFrontiers[0] ?? null;
      if (v.activeFrontiers.length >= 2) {
        let bestMs: number | null = null;
        for (const frontier of v.activeFrontiers) {
          const ch = v.chapters.find((item) => item.id === frontier.chapterId);
          const ms = ch ? chapterActivityMs(ch) : null;
          if (ms !== null && (bestMs === null || ms > bestMs)) {
            bestMs = ms;
            preferredFrontier = frontier;
          }
        }
      }

      const preferredChapter = preferredFrontier
        ? (v.chapters.find((c) => c.id === preferredFrontier.chapterId) ?? null)
        : null;
      const preferredStep = preferredFrontier
        ? (preferredChapter?.steps.find((s) => s.id === preferredFrontier.stepId) ?? null)
        : null;

      const summary: HomePathSummaryView = {
        ...v.path,
        done: v.totals.done,
        total: v.totals.total,
        xp: v.totals.xp,
        xpTotal: v.totals.xpTotal,
        chapterCount: v.chapters.length,
        currentStepTitle: preferredStep?.title ?? null,
        openBranchCount: v.activeFrontiers.length,
        lastActivityAt: new Date(lastActivityMs).toISOString(),
      };

      return {
        view: v,
        lastActivityMs,
        preferredChapter,
        preferredStep,
        summary,
      };
    });

    derived.sort((a, b) => {
      if (b.lastActivityMs !== a.lastActivityMs) return b.lastActivityMs - a.lastActivityMs;
      const updatedDiff = Date.parse(b.view.path.updatedAt) - Date.parse(a.view.path.updatedAt);
      if (updatedDiff !== 0) return updatedDiff;
      return a.view.path.id.localeCompare(b.view.path.id);
    });

    let continueStudying: HomeContinueStudyingView | null = null;
    for (const entry of derived) {
      if (entry.preferredChapter && entry.preferredStep) {
        continueStudying = {
          pathId: entry.view.path.id,
          pathTitle: entry.view.path.title,
          chapterId: entry.preferredChapter.id,
          chapterTitle: entry.preferredChapter.title,
          chapterDone: entry.preferredChapter.done,
          chapterTotal: entry.preferredChapter.total,
          stepId: entry.preferredStep.id,
          stepNumber: entry.preferredStep.number,
          stepTitle: entry.preferredStep.title,
          studyBriefMarkdown: entry.preferredStep.studyBriefMarkdown,
          xp: entry.preferredStep.xp,
          completionMode: entry.preferredStep.completionMode,
          openBranchCount: entry.view.activeFrontiers.length,
        };
        break;
      }
    }

    const badgeCandidates: Array<
      HomeClosestBadgeView & { done: number; total: number; pathRank: number; badgeIndex: number }
    > = [];
    for (const [pathRank, entry] of derived.entries()) {
      const chapterNumberById = new Map(entry.view.chapters.map((c) => [c.id, c.number]));
      for (const [badgeIndex, badge] of entry.view.badges.entries()) {
        if (badge.earnedAt !== null) continue;
        const done = badge.progress ? badge.progress.done : 0;
        const total = badge.progress ? badge.progress.total : 1;
        if (total <= 0) continue;
        const chapterNumber =
          badge.rule.kind === "chapterComplete"
            ? (chapterNumberById.get(badge.rule.chapterId) ?? null)
            : null;
        badgeCandidates.push({
          pathId: entry.view.path.id,
          pathTitle: entry.view.path.title,
          chapterNumber,
          badge,
          done,
          total,
          pathRank,
          badgeIndex,
        });
      }
    }

    badgeCandidates.sort((a, b) => {
      const ratioDiff = b.done * a.total - a.done * b.total;
      if (ratioDiff !== 0) return ratioDiff;
      const remainingDiff = a.total - a.done - (b.total - b.done);
      if (remainingDiff !== 0) return remainingDiff;
      if (a.pathRank !== b.pathRank) return a.pathRank - b.pathRank;
      return a.badgeIndex - b.badgeIndex;
    });

    const winner = badgeCandidates[0];
    const closestBadge: HomeClosestBadgeView | null = winner
      ? {
          pathId: winner.pathId,
          pathTitle: winner.pathTitle,
          chapterNumber: winner.chapterNumber,
          badge: winner.badge,
        }
      : null;

    const activityPriority: Record<HomeRecentActivityItem["kind"], number> = {
      completed_step: 0,
      earned_badge: 1,
      failed_quiz: 2,
      updated_note: 3,
    };
    const activityCandidates: Array<{
      occurredAtMs: number;
      tieKey: string;
      item: HomeRecentActivityItem;
    }> = [];
    const activeStepMeta = new Map<
      string,
      { pathId: string; pathTitle: string; stepTitle: string }
    >();
    const failedQuizzes: HomeFailedQuizAttentionItem[] = [];
    const pendingChapterSummaries: HomePendingChapterSummaryAttentionItem[] = [];

    for (const entry of derived) {
      const pathId = entry.view.path.id;
      const pathTitle = entry.view.path.title;
      for (const chapter of entry.view.chapters) {
        if (
          chapter.total > 0 &&
          chapter.done === chapter.total &&
          chapter.summaryGeneratedAt === null
        ) {
          let maxCompletedMs: number | null = null;
          for (const step of chapter.steps) {
            if (step.completedAt) {
              const parsed = Date.parse(step.completedAt);
              if (!Number.isNaN(parsed) && (maxCompletedMs === null || parsed > maxCompletedMs)) {
                maxCompletedMs = parsed;
              }
            }
          }
          if (maxCompletedMs !== null) {
            pendingChapterSummaries.push({
              pathId,
              pathTitle,
              chapterId: chapter.id,
              chapterTitle: chapter.title,
              completedAt: new Date(maxCompletedMs).toISOString(),
            });
          }
        }

        for (const step of chapter.steps) {
          activeStepMeta.set(step.id, { pathId, pathTitle, stepTitle: step.title });

          if (step.completedAt) {
            const ms = Date.parse(step.completedAt);
            if (!Number.isNaN(ms)) {
              activityCandidates.push({
                occurredAtMs: ms,
                tieKey: `${pathId}:${step.id}`,
                item: {
                  kind: "completed_step",
                  pathId,
                  pathTitle,
                  stepId: step.id,
                  stepTitle: step.title,
                  method:
                    step.completionMethod ??
                    (step.completionMode === "quiz" ? "override" : "manual"),
                  xp: step.xp,
                  occurredAt: step.completedAt,
                },
              });
            }
          } else if (step.lockState === "unlocked") {
            const latestAttempt = latestQuizAttemptByStep.get(step.id);
            if (latestAttempt && !latestAttempt.passed) {
              failedQuizzes.push({
                pathId,
                pathTitle,
                stepId: step.id,
                stepTitle: step.title,
                lastScorePercent: latestAttempt.scorePercent,
                attemptedAt: latestAttempt.attemptedAt,
              });
            }
          }

          const note = notesByStep.get(step.id);
          if (note) {
            const ms = Date.parse(note.updatedAt);
            if (!Number.isNaN(ms)) {
              activityCandidates.push({
                occurredAtMs: ms,
                tieKey: `${pathId}:${step.id}`,
                item: {
                  kind: "updated_note",
                  pathId,
                  pathTitle,
                  stepId: step.id,
                  stepTitle: step.title,
                  occurredAt: note.updatedAt,
                },
              });
            }
          }
        }
      }

      for (const badge of entry.view.badges) {
        if (!badge.earnedAt) continue;
        const ms = Date.parse(badge.earnedAt);
        if (!Number.isNaN(ms)) {
          activityCandidates.push({
            occurredAtMs: ms,
            tieKey: `${pathId}:${badge.id}`,
            item: {
              kind: "earned_badge",
              pathId,
              pathTitle,
              badgeId: badge.id,
              badgeTitle: badge.name,
              occurredAt: badge.earnedAt,
            },
          });
        }
      }
    }

    for (const attempt of failedQuizAttempts) {
      const meta = activeStepMeta.get(attempt.stepId);
      if (!meta) continue;
      const ms = Date.parse(attempt.createdAt);
      if (!Number.isNaN(ms)) {
        activityCandidates.push({
          occurredAtMs: ms,
          tieKey: `${meta.pathId}:${attempt.stepId}:${attempt.id}`,
          item: {
            kind: "failed_quiz",
            pathId: meta.pathId,
            pathTitle: meta.pathTitle,
            stepId: attempt.stepId,
            stepTitle: meta.stepTitle,
            scorePercent: attempt.scorePercent,
            occurredAt: attempt.createdAt,
          },
        });
      }
    }

    activityCandidates.sort((a, b) => {
      if (b.occurredAtMs !== a.occurredAtMs) return b.occurredAtMs - a.occurredAtMs;
      const kindDiff = activityPriority[a.item.kind] - activityPriority[b.item.kind];
      if (kindDiff !== 0) return kindDiff;
      return a.tieKey.localeCompare(b.tieKey);
    });
    failedQuizzes.sort((a, b) => Date.parse(b.attemptedAt) - Date.parse(a.attemptedAt));
    pendingChapterSummaries.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));

    return {
      totals: {
        ...learnerTotals,
        activeStepsDone,
        activeStepsTotal,
        activeBadgesEarned,
        activeBadgesTotal,
        stepsCompletedThisWeek,
      },
      streak,
      paths: derived.map((entry) => entry.summary),
      continueStudying,
      allActivePathsComplete: derived.length > 0 && continueStudying === null,
      closestBadge,
      attention: {
        failedQuizzes,
        pendingChapterSummaries: pendingChapterSummaries.slice(0, 2),
      },
      recentActivity: activityCandidates.slice(0, 5).map((entry) => entry.item),
    };
  }

  function newlyEarned(before: PathProgressView, after: PathProgressView): string[] {
    const had = new Set(before.badges.filter((badge) => badge.earnedAt).map((badge) => badge.id));
    return after.badges
      .filter((badge) => badge.earnedAt && !had.has(badge.id))
      .map((badge) => badge.id);
  }

  async function handleCompletion(method: "PUT" | "DELETE", request: Request, stepId: string) {
    const text = await request.text();
    const parsedBody = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    calls.push({ method, stepId, body: parsedBody });
    const gateIndex = gates.findIndex((entry) => entry.method === method);
    const gate = gateIndex >= 0 ? gates.splice(gateIndex, 1)[0] : undefined;
    if (gate && !gate.afterApply) await gate.wait;
    const failure = failures.findIndex(
      (entry) => entry.method === method && (entry.stepId === undefined || entry.stepId === stepId),
    );
    if (failure >= 0) {
      failures.splice(failure, 1);
      return honoErrorResponse(500, "INTERNAL", "boom");
    }
    const pathId = stepToPathId.get(stepId);
    if (!pathId) return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
    const before = viewFor(pathId);
    if (!before) return honoErrorResponse(404, "NOT_FOUND", "Unknown path");

    const stepView = before.chapters
      .flatMap((chapter) => chapter.steps)
      .find((entry) => entry.id === stepId);
    if (!stepView) return honoErrorResponse(404, "NOT_FOUND", "Unknown step");

    if (method === "PUT") {
      if (stepView.lockState === "locked") {
        return honoErrorResponse(409, "STEP_LOCKED", "Step is locked");
      }
      const override = parsedBody?.override === true;
      if (stepView.completionMode === "quiz" && !override) {
        return honoErrorResponse(422, "QUIZ_REQUIRED", "Quiz Step requires override");
      }
      const requested = parsedBody?.completedAt as string | undefined;
      const existing = completed.get(stepId);
      const nextMethod: CompletionMethod =
        stepView.completionMode === "quiz" ? "override" : "manual";
      if (existing?.method === "quiz") {
        if (requested) {
          return honoErrorResponse(409, "STICKY_QUIZ_COMPLETION", "Quiz completion is sticky");
        }
      } else if (requested || !existing) {
        completed.set(stepId, {
          completedAt: requested ?? new Date().toISOString(),
          method: nextMethod,
        });
      }
    } else {
      const existing = completed.get(stepId);
      if (existing?.method === "quiz") {
        return honoErrorResponse(409, "STICKY_QUIZ_COMPLETION", "Quiz completion is sticky");
      }
      completed.delete(stepId);
    }

    const after = viewFor(pathId);
    if (!after) return honoErrorResponse(404, "NOT_FOUND", "Unknown path");

    const result: CompletionResult = {
      view: after,
      xpDelta: after.totals.xp - before.totals.xp,
      newlyEarnedBadgeIds: newlyEarned(before, after),
      streakChanged:
        after.streak.current !== before.streak.current ||
        after.streak.thisWeekCounted !== before.streak.thisWeekCounted,
    };
    if (gate?.afterApply) await gate.wait;
    return HttpResponse.json(result);
  }

  async function handlePatchPath(request: Request, pathId: string) {
    const text = await request.text();
    const parsed = (text ? JSON.parse(text) : {}) as { status?: PathStatus };
    lifecycleCalls.push({ method: "PATCH", pathId, body: parsed });

    const failureIdx = lifecycleFailures.findIndex(
      (entry) =>
        entry.method === "PATCH" && (entry.pathId === undefined || entry.pathId === pathId),
    );
    if (failureIdx >= 0) {
      lifecycleFailures.splice(failureIdx, 1);
      return honoErrorResponse(500, "INTERNAL", "Could not update Path");
    }

    if (parsed.status !== "active" && parsed.status !== "archived") {
      return honoErrorResponse(422, "VALIDATION_ERROR", "At least one field must be provided");
    }

    const found = initialPaths.find((p) => p.path.id === pathId);
    if (!found) {
      return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
    }

    found.path = {
      ...found.path,
      status: parsed.status,
      updatedAt: new Date().toISOString(),
    };

    const updated = viewFor(pathId);
    if (!updated) {
      return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
    }
    return HttpResponse.json(updated);
  }

  async function handleDeletePath(pathId: string) {
    lifecycleCalls.push({ method: "DELETE", pathId, body: null });

    const failureIdx = lifecycleFailures.findIndex(
      (entry) =>
        entry.method === "DELETE" && (entry.pathId === undefined || entry.pathId === pathId),
    );
    if (failureIdx >= 0) {
      lifecycleFailures.splice(failureIdx, 1);
      return honoErrorResponse(500, "INTERNAL", "Could not delete Path");
    }

    const index = initialPaths.findIndex((p) => p.path.id === pathId);
    if (index < 0) {
      return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
    }

    const [removed] = initialPaths.splice(index, 1);
    if (removed) {
      for (const chapter of removed.chapters) {
        for (const step of chapter.steps) {
          if (completed.delete(step.id)) {
            deletedCompletedPath = true;
          }
          stepToPathId.delete(step.id);
        }
      }
    }

    const result: DeletePathResult = {
      deletedPathId: pathId,
      totals: computeLearnerTotals(),
      streak: deriveGlobalStreak(),
    };
    return HttpResponse.json(result);
  }

  /** Mirrors the API recording a sticky `quiz` Completion when a Quiz Attempt first passes. */
  function recordQuizCompletion(pathId: string, stepId: string): CompletionResult | null {
    const before = viewFor(pathId);
    if (!before || completed.has(stepId)) return null;
    const now = new Date().toISOString();
    completed.set(stepId, { completedAt: now, method: "quiz" });
    latestQuizAttemptByStep.set(stepId, { scorePercent: 100, passed: true, attemptedAt: now });
    const after = viewFor(pathId);
    if (!after) return null;
    return {
      view: after,
      xpDelta: after.totals.xp - before.totals.xp,
      newlyEarnedBadgeIds: newlyEarned(before, after),
      streakChanged:
        before.streak.current !== after.streak.current ||
        before.streak.thisWeekCounted !== after.streak.thisWeekCounted,
    };
  }

  server.use(
    ...BASES.flatMap((base) => [
      http.get(`${base}/api/v1/home`, () => {
        return HttpResponse.json(homeView());
      }),
      http.get(`${base}/api/v1/intakes`, () => {
        return HttpResponse.json({ intakes: [] });
      }),
      http.get(`${base}/api/v1/paths`, ({ request }) => {
        const url = new URL(request.url, "http://localhost:9999");
        return HttpResponse.json(listView(url.searchParams.get("status")));
      }),
      http.get(`${base}/api/v1/paths/:pathId`, ({ params }) => {
        const found = viewFor(String(params.pathId));
        if (!found) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
        }
        return HttpResponse.json(found);
      }),
      http.patch(`${base}/api/v1/paths/:pathId`, ({ request, params }) =>
        handlePatchPath(request, String(params.pathId)),
      ),
      http.delete(`${base}/api/v1/paths/:pathId`, ({ params }) =>
        handleDeletePath(String(params.pathId)),
      ),
      http.get(`${base}/api/v1/paths/:pathId/steps/:stepId`, ({ params }) => {
        const found = stepDetailFor(String(params.pathId), String(params.stepId));
        if (!found) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        return HttpResponse.json(found);
      }),
      http.post(`${base}/api/v1/steps/:stepId/resources`, async ({ request, params }) => {
        const stepId = String(params.stepId);
        const text = await request.text();
        const body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
        calls.push({ method: "POST", stepId, body });

        if (!stepToPathId.has(stepId)) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        const title = typeof body.title === "string" ? body.title.trim() : "";
        const url = typeof body.url === "string" ? body.url.trim() : "";
        const kind =
          typeof body.kind === "string" && body.kind.trim() ? body.kind.trim() : "article";

        if (!title || !isValidHttpsUrl(url)) {
          return honoErrorResponse(
            422,
            "VALIDATION_ERROR",
            !title ? "Title is required" : "URL must be a valid https:// address",
          );
        }

        const list = resourcesByStep.get(stepId) ?? [];
        const maxOrder = list.reduce((max, item) => Math.max(max, item.orderIndex), -1);
        const created: ResourceView = {
          id: `custom-res-${resourceCounter++}`,
          orderIndex: maxOrder + 1,
          title,
          url,
          kind,
          domain: extractDomain(url),
          ogImageUrl: null,
        };
        list.push(created);
        resourcesByStep.set(stepId, list);
        return HttpResponse.json(created, { status: 201 });
      }),
      http.delete(`${base}/api/v1/steps/:stepId/resources/:resourceId`, ({ params }) => {
        const stepId = String(params.stepId);
        const resourceId = String(params.resourceId);
        calls.push({ method: "DELETE", stepId, resourceId, body: null });

        const list = resourcesByStep.get(stepId);
        if (!list) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        const idx = list.findIndex((item) => item.id === resourceId);
        if (idx < 0) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown resource");
        }
        list.splice(idx, 1);
        return HttpResponse.json({ id: resourceId, deleted: true });
      }),
      http.get(`${base}/api/v1/steps/:stepId/note`, ({ params }) => {
        const stepId = String(params.stepId);
        if (!stepToPathId.has(stepId)) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        return HttpResponse.json({ stepId, note: notesByStep.get(stepId) ?? null });
      }),
      http.put(`${base}/api/v1/steps/:stepId/note`, async ({ request, params }) => {
        const stepId = String(params.stepId);
        const body = (await request.json()) as { contentMarkdown?: string };
        const contentMarkdown = body.contentMarkdown ?? "";
        noteCalls.push({ stepId, contentMarkdown });

        if (noteFailuresRemaining > 0) {
          noteFailuresRemaining -= 1;
          return honoErrorResponse(500, "INTERNAL", "Could not save Note");
        }
        if (!stepToPathId.has(stepId)) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        if (contentMarkdown.trim().length === 0) {
          notesByStep.delete(stepId);
          return HttpResponse.json({ stepId, note: null });
        }
        const note: StepNote = { contentMarkdown, updatedAt: new Date().toISOString() };
        notesByStep.set(stepId, note);
        return HttpResponse.json({ stepId, note });
      }),
      http.get(`${base}/api/v1/paths/:pathId/notes`, ({ params }) => {
        const found = pathNotesFor(String(params.pathId));
        if (!found) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown path");
        }
        return HttpResponse.json(found);
      }),
      http.get(`${base}/api/v1/chapters/:chapterId/summary`, ({ params }) => {
        const chapterId = String(params.chapterId);
        summaryCalls.push({ method: "GET", chapterId });
        if (!findChapterContext(chapterId)) {
          return honoErrorResponse(404, "NOT_FOUND", "Chapter not found");
        }
        const existing = summariesByChapter.get(chapterId);
        return HttpResponse.json(
          existing ?? {
            chapterId,
            summaryMarkdown: null,
            summaryGeneratedAt: null,
          },
        );
      }),
      http.post(`${base}/api/v1/chapters/:chapterId/summary`, async ({ request, params }) => {
        const chapterId = String(params.chapterId);
        const text = await request.text();
        const body = text ? (JSON.parse(text) as { regenerate?: boolean }) : {};
        const regenerate = body.regenerate === true;
        summaryCalls.push({ method: "POST", chapterId, regenerate });

        if (!findChapterContext(chapterId)) {
          return honoErrorResponse(404, "NOT_FOUND", "Chapter not found");
        }

        const existing = summariesByChapter.get(chapterId);
        if (existing?.summaryMarkdown && !regenerate) {
          return createSseStreamResponse([
            { event: "chunk", data: { delta: existing.summaryMarkdown } },
            { event: "done", data: { summary: existing, cached: true } },
          ]);
        }

        if (summaryQuotaLimit !== null && summaryQuotaUsed >= summaryQuotaLimit) {
          const resetAt = "2026-12-05T00:00:00.000Z";
          return honoErrorResponse(
            429,
            "AI_QUOTA_EXCEEDED",
            `AI quota reached for Chapter Summaries (${summaryQuotaUsed}/${summaryQuotaLimit} in the last 1440 minutes). Try again after ${resetAt}.`,
            {
              operation: "chapter_summary",
              label: "Chapter Summaries",
              used: summaryQuotaUsed,
              limit: summaryQuotaLimit,
              remaining: 0,
              windowMinutes: 1440,
              resetAt,
              retryAfterSeconds: 3600,
            },
          );
        }

        summaryQuotaUsed += 1;
        const markdown = buildFakeChapterSummaryMarkdown(chapterId);
        const generatedAt = new Date(Date.UTC(2026, 11, 4, 12, 0, summaryCounter++)).toISOString();
        const saved: ChapterSummaryView = {
          chapterId,
          summaryMarkdown: markdown,
          summaryGeneratedAt: generatedAt,
        };
        summariesByChapter.set(chapterId, saved);

        const midpoint = Math.max(1, Math.floor(markdown.length / 2));
        return createSseStreamResponse([
          { event: "chunk", data: { delta: markdown.slice(0, midpoint) } },
          { event: "chunk", data: { delta: markdown.slice(midpoint) } },
          { event: "done", data: { summary: saved, cached: false } },
        ]);
      }),
      http.post(`${base}/api/v1/paths/:pathId/steps/:stepId/study-guide`, ({ params }) => {
        const pathId = String(params.pathId);
        const stepId = String(params.stepId);
        studyGuideCalls.push({ pathId, stepId });

        const detail = stepDetailFor(pathId, stepId);
        if (!detail) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        if (detail.step.lockState === "locked") {
          return honoErrorResponse(
            409,
            "STEP_LOCKED",
            "Unlock this Step before generating its Study Guide.",
          );
        }

        const isManual = detail.step.completionMode === "manual";
        const markdown = isManual
          ? [
              "## Deliverable & Approach",
              `Complete the hands-on task for **${detail.step.title}**.`,
              "## Key Concepts & Pitfalls",
              "Verify preconditions explicitly before executing changes.",
              "## Verification Checklist",
              "- [ ] Reproducible output matches target criteria",
              "- [ ] Edge cases documented in Notes",
              "## Stuck? Next Moves",
              "Isolate the minimal failing case and ask the Tutor.",
              "Finished the deliverable? Mark this Step complete.",
            ].join("\n\n")
          : [
              "## How to approach this Step",
              `Study **${detail.step.title}** systematically before taking the Quiz.`,
              "## Core Concepts & Mental Models",
              "Separate structural trust boundaries from untrusted inputs.",
              "## Worked Example / Walkthrough",
              "```ts\nconst safe = validateInput(raw);\n```",
              "## Common Pitfalls",
              "- Skipping validation at entry boundaries.",
              "## Quick Self-Check",
              `1. What invariant protects ${detail.step.title}?`,
              "2. Which pitfall breaks naive implementations?",
              "Ready to test yourself? Take the Quiz.",
            ].join("\n\n");

        const generatedAt = new Date(Date.UTC(2026, 11, 5, 14, 0, guideCounter++)).toISOString();
        studyGuidesByStep.set(stepId, {
          studyGuideMarkdown: markdown,
          studyGuideGeneratedAt: generatedAt,
        });

        const mid = Math.max(1, Math.floor(markdown.length / 2));
        return createSseStreamResponse([
          { event: "chunk", data: { delta: markdown.slice(0, mid) } },
          { event: "chunk", data: { delta: markdown.slice(mid) } },
          {
            event: "done",
            data: {
              stepId,
              studyGuideMarkdown: markdown,
              studyGuideGeneratedAt: generatedAt,
            },
          },
        ]);
      }),
      http.get(`${base}/api/v1/paths/:pathId/steps/:stepId/tutor/messages`, ({ params }) => {
        const pathId = String(params.pathId);
        const stepId = String(params.stepId);
        tutorCalls.push({ method: "GET", pathId, stepId });
        if (!stepDetailFor(pathId, stepId)) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        return HttpResponse.json({
          stepId,
          messages: tutorMessagesByStep.get(stepId) ?? [],
        });
      }),
      http.post(
        `${base}/api/v1/paths/:pathId/steps/:stepId/tutor/messages`,
        async ({ request, params }) => {
          const pathId = String(params.pathId);
          const stepId = String(params.stepId);
          const body = (await request.json().catch(() => ({}))) as { content?: string };
          const content = (body.content ?? "").trim();
          tutorCalls.push({ method: "POST", pathId, stepId, content });

          const detail = stepDetailFor(pathId, stepId);
          if (!detail) {
            return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
          }
          if (detail.step.lockState === "locked") {
            return honoErrorResponse(409, "STEP_LOCKED", "Unlock this Step to use Tutor.");
          }
          if (!content) {
            return honoErrorResponse(422, "VALIDATION_ERROR", "Message cannot be empty");
          }

          const existing = tutorMessagesByStep.get(stepId) ?? [];
          const baseOrder = existing.length;
          const userMsg: StepTutorMessageView = {
            id: `tutor-msg-${tutorMsgCounter++}`,
            role: "user",
            content,
            orderIndex: baseOrder,
            createdAt: new Date(Date.UTC(2026, 11, 5, 14, 5, tutorMsgCounter)).toISOString(),
          };
          const replyText = /\b(?:which\s+(?:option|answer)|A\))/i.test(content)
            ? `I can't pick an A/B/C/D answer option for **${detail.step.title}**. Focus on which invariant rules out the wrong path.`
            : `Tutor tip for **${detail.step.title}**: ground your answer in the boundary invariant (${content.slice(0, 40)}).`;
          const assistantMsg: StepTutorMessageView = {
            id: `tutor-msg-${tutorMsgCounter++}`,
            role: "assistant",
            content: replyText,
            orderIndex: baseOrder + 1,
            createdAt: new Date(Date.UTC(2026, 11, 5, 14, 5, tutorMsgCounter)).toISOString(),
          };
          const updated = [...existing, userMsg, assistantMsg];
          tutorMessagesByStep.set(stepId, updated);

          return createSseStreamResponse([
            { event: "chunk", data: { delta: replyText } },
            {
              event: "done",
              data: {
                userMessage: userMsg,
                assistantMessage: assistantMsg,
                messages: updated,
              },
            },
          ]);
        },
      ),
      http.delete(`${base}/api/v1/paths/:pathId/steps/:stepId/tutor/messages`, ({ params }) => {
        const pathId = String(params.pathId);
        const stepId = String(params.stepId);
        tutorCalls.push({ method: "DELETE", pathId, stepId });

        const detail = stepDetailFor(pathId, stepId);
        if (!detail) {
          return honoErrorResponse(404, "NOT_FOUND", "Unknown step");
        }
        if (detail.step.lockState === "locked") {
          return honoErrorResponse(409, "STEP_LOCKED", "Step is locked");
        }
        const prev = tutorMessagesByStep.get(stepId) ?? [];
        tutorMessagesByStep.delete(stepId);
        return HttpResponse.json({
          stepId,
          deletedCount: prev.length,
        });
      }),
      http.put(`${base}/api/v1/completions/:stepId`, ({ request, params }) =>
        handleCompletion("PUT", request, String(params.stepId)),
      ),
      http.delete(`${base}/api/v1/completions/:stepId`, ({ request, params }) =>
        handleCompletion("DELETE", request, String(params.stepId)),
      ),
    ]),
  );

  return {
    calls,
    lifecycleCalls,
    noteCalls,
    summaryCalls,
    studyGuideCalls,
    tutorCalls,
    seedStudyGuide(
      stepId: string,
      studyGuideMarkdown: string,
      studyGuideGeneratedAt = "2026-12-04T12:00:00.000Z",
    ) {
      studyGuidesByStep.set(stepId, { studyGuideMarkdown, studyGuideGeneratedAt });
    },
    seedTutorMessages(stepId: string, messages: StepTutorMessageView[]) {
      tutorMessagesByStep.set(stepId, [...messages]);
    },
    seedQuizAttempt(
      stepId: string,
      attempt: { scorePercent: number; passed: boolean; attemptedAt?: string },
    ) {
      const attemptedAt = attempt.attemptedAt ?? new Date().toISOString();
      latestQuizAttemptByStep.set(stepId, {
        scorePercent: attempt.scorePercent,
        passed: attempt.passed,
        attemptedAt,
      });
      if (!attempt.passed) {
        failedQuizAttempts.push({
          id: `failed-quiz-${failedQuizCounter++}`,
          stepId,
          scorePercent: attempt.scorePercent,
          createdAt: attemptedAt,
        });
      }
    },
    seedChapterSummary(
      chapterId: string,
      summaryMarkdown: string,
      summaryGeneratedAt = "2026-11-20T12:00:00.000Z",
    ) {
      summariesByChapter.set(chapterId, { chapterId, summaryMarkdown, summaryGeneratedAt });
    },
    setSummaryQuotaLimit(limit: number | null) {
      summaryQuotaLimit = limit;
    },
    seedNote(stepId: string, contentMarkdown: string, updatedAt = new Date().toISOString()) {
      notesByStep.set(stepId, { contentMarkdown, updatedAt });
    },
    recordFailedQuizAttempt(
      stepId: string,
      scorePercent: number,
      createdAt = new Date().toISOString(),
    ) {
      failedQuizAttempts.push({
        id: `failed-quiz-${failedQuizCounter++}`,
        stepId,
        scorePercent,
        createdAt,
      });
      latestQuizAttemptByStep.set(stepId, {
        scorePercent,
        passed: false,
        attemptedAt: createdAt,
      });
    },
    noteFor(stepId: string) {
      return notesByStep.get(stepId) ?? null;
    },
    failNextNoteSave(times = 1) {
      noteFailuresRemaining += times;
    },
    view(pathId: string = initialPaths[0]?.path.id ?? "path-appsec") {
      const found = viewFor(pathId);
      if (!found) {
        throw new Error(`Unknown pathId ${pathId}`);
      }
      return found;
    },
    stepDetail(pathId: string, stepId: string) {
      return stepDetailFor(pathId, stepId);
    },
    recordQuizCompletion,
    listView,
    homeView,
    failNext(method: FakeCall["method"], stepId?: string) {
      failures.push({ method, stepId });
    },
    failNextLifecycle(method: FakePathLifecycleCall["method"], pathId?: string) {
      lifecycleFailures.push({ method, pathId });
    },
    holdNext(method: FakeCall["method"], options: { afterApply?: boolean } = {}) {
      let release!: () => void;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      gates.push({ method, wait, afterApply: options.afterApply ?? false });
      return release;
    },
  };
}

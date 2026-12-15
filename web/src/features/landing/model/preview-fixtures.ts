import type { StreakView } from "@/shared/api/generated/models/streakView";

export type PreviewToolTab = "study-guide" | "tutor" | "quiz";

export interface PreviewChapter {
  id: string;
  label: string;
  title: string;
  initialState: "complete" | "active" | "locked";
}

export interface PreviewStudyGuideItem {
  id: string;
  label: string;
  description: string;
}

export interface PreviewTutorDemo {
  learnerQuestion: string;
  tutorReply: string;
  followUpPrompt: string;
  followUpReply: string;
  isolationNote: string;
}

export interface PreviewQuizOption {
  id: string;
  label: string;
  correct: boolean;
  feedback: string;
}

export interface PreviewQuizDemo {
  stem: string;
  options: ReadonlyArray<PreviewQuizOption>;
  promptHint: string;
  completionSummary: string;
}

export interface PreviewDemoFixture {
  defaultTopicTitle: string;
  activeChapterSubtitle: string;
  initialStepsDone: number;
  totalSteps: number;
  stepXp: number;
  initialPathXp: number;
  initialChaptersDone: number;
  totalChapters: number;
  chapters: ReadonlyArray<PreviewChapter>;
  studyGuideItems: ReadonlyArray<PreviewStudyGuideItem>;
  verifiedResource: {
    title: string;
    detail: string;
    statusLabel: string;
  };
  tutor: PreviewTutorDemo;
  quiz: PreviewQuizDemo;
  streak: StreakView;
  badge: {
    numeral: number;
    title: string;
    earnedTitle: string;
    lockedDescription: string;
    earnedDescription: string;
  };
}

function buildWeeks(countedFlags: ReadonlyArray<boolean>) {
  const startDates = [
    "2026-09-28",
    "2026-10-05",
    "2026-10-12",
    "2026-10-19",
    "2026-10-26",
    "2026-11-02",
    "2026-11-09",
    "2026-11-16",
    "2026-11-23",
    "2026-11-30",
    "2026-12-07",
    "2026-12-14",
  ];
  return startDates.map((weekStart, index) => ({
    weekStart,
    counted: countedFlags[index] ?? false,
  }));
}

export const WORKSPACE_PREVIEW_DEMO: PreviewDemoFixture = {
  defaultTopicTitle: "Your Path",
  activeChapterSubtitle: "Chapter 2: Guided Practice",
  initialStepsDone: 3,
  totalSteps: 4,
  stepXp: 50,
  initialPathXp: 150,
  initialChaptersDone: 1,
  totalChapters: 3,
  chapters: [
    {
      id: "ch-1",
      label: "Ch. 1",
      title: "Foundations",
      initialState: "complete",
    },
    {
      id: "ch-2",
      label: "Ch. 2",
      title: "Practice",
      initialState: "active",
    },
    {
      id: "ch-3",
      label: "Ch. 3",
      title: "Applied Project",
      initialState: "locked",
    },
  ],
  studyGuideItems: [
    {
      id: "core-idea",
      label: "Core idea",
      description:
        "A concise, plain-language breakdown tailored to the background you shared in your Intake.",
    },
    {
      id: "worked-example",
      label: "Worked example",
      description:
        "One concrete walk-through showing how the concept works in practice, without filler.",
    },
  ],
  verifiedResource: {
    title: "Verified external Resource",
    detail: "Every external link is checked before your Path starts.",
    statusLabel: "Verified",
  },
  tutor: {
    learnerQuestion: "Can you give me a hint on this concept without giving away the answer?",
    tutorReply:
      "Start by separating what you already know from the single rule that changes the outcome. Want a quick analogy?",
    followUpPrompt: "Ask for a simpler analogy",
    followUpReply:
      "Think of it like learning a recipe: list the base ingredients you already recognize, then focus on the one change that alters the result. Once that rule clicks, you can spot it in new problems on your own.",
    isolationNote: "Reads your Study Guide and Notes. Strictly isolated from Quiz answers.",
  },
  quiz: {
    stem: "In Kora, what unlocks the next Chapter in your Path?",
    options: [
      {
        id: "opt-skim",
        label: "Skimming the page for thirty seconds",
        correct: false,
        feedback: "Not quite. Kora only counts real Completions, not passive scrolling.",
      },
      {
        id: "opt-prerequisites",
        label: "Completing every Prerequisite Chapter before it",
        correct: true,
        feedback:
          "Step complete. +50 XP earned, Chapter 2 finished, and Chapter 3 is now unlocked.",
      },
      {
        id: "opt-monday",
        label: "Waiting until the next Monday resets",
        correct: false,
        feedback:
          "Not quite. Your pace is up to you, and new Chapters unlock as soon as you finish their Prerequisites.",
      },
    ],
    promptHint: "Pick an answer to test how a Step Completion updates your ledger.",
    completionSummary:
      "Step complete. +50 XP earned, Chapter 2 finished, and Chapter 3 is now unlocked.",
  },
  streak: {
    current: 3,
    longest: 4,
    thisWeekCounted: false,
    weekClosesAt: "2026-12-20T23:59:59Z",
    weeks: buildWeeks([
      false,
      true,
      true,
      false,
      true,
      false,
      false,
      false,
      true,
      true,
      true,
      false,
    ]),
  },
  badge: {
    numeral: 2,
    title: "Chapter 2 Badge",
    earnedTitle: "Chapter 2 Badge earned",
    lockedDescription: "Finish Step 4 in Chapter 2 to close this ring.",
    earnedDescription: "Chapter 2 complete. Badge ring closed.",
  },
};

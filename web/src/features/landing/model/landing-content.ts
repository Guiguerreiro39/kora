export const LANDING_TITLE = "Kora — Structured AI learning Paths";

export const LANDING_DESCRIPTION =
  "Turn any topic into a structured AI learning Path with Study Guides, Tutor coaching, Quizzes, and weekly Streaks.";

export interface LandingStage {
  number: string;
  title: string;
  description: string;
}

export const LANDING_STAGES: ReadonlyArray<LandingStage> = [
  {
    number: "01",
    title: "Intake & Draft Path",
    description:
      "Clarify your topic, starting baseline, and weekly pace in an adaptive Intake conversation. Review your Intake Brief and inspect or revise the generated Draft Path—linear or branching with Prerequisites—before you start.",
  },
  {
    number: "02",
    title: "Study Guides, Tutor & Quizzes",
    description:
      "Work through unlocked Chapters and Steps at your own pace. Read each Study Brief, generate an on-demand Study Guide, probe concepts with the Step Tutor, keep Notes, and pass the Quiz or tick off hands-on Steps.",
  },
  {
    number: "03",
    title: "A ledger, not a game board",
    description:
      "Track real Completions with Chapter progress segments, Chapter Summaries, path-scoped Badges, tabular XP, and a Monday-to-Sunday Streak calibrated to your timezone.",
  },
];

export const LANDING_STARTER_TOPICS = [
  "Web Application Security",
  "Rust Systems Programming",
  "Kubernetes & Cloud Infrastructure",
  "SQL & Database Internals",
] as const;

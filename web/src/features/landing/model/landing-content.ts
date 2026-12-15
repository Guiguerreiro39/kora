export const LANDING_TITLE = "Kora — Structured AI learning Paths";

export const LANDING_DESCRIPTION =
  "Turn any deep topic into a branching AI learning Path with verified Resources, Study Guides, a Tutor, Quizzes, and weekly Streaks.";

export interface LandingNavLink {
  href: string;
  label: string;
}

export const LANDING_NAV_LINKS: ReadonlyArray<LandingNavLink> = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#workspace", label: "Workspace" },
  { href: "#why-kora", label: "Why Kora" },
];

export interface HeroDiagramCaption {
  label: string;
  detail: string;
}

export const HERO_DIAGRAM_CAPTIONS: ReadonlyArray<HeroDiagramCaption> = [
  {
    label: "Intake Brief",
    detail: "Baseline, weekly pace, depth, and explicit exclusions.",
  },
  {
    label: "Branching Chapters",
    detail: "Strict Prerequisites and parallel Branches you unlock.",
  },
  {
    label: "Verified Steps",
    detail: "Checked external Resources paired with Study Guides.",
  },
  {
    label: "Weekly Ledger",
    detail: "Real Completions, tabular XP, and timezone Streaks.",
  },
];

export type LandingStageId = "intake" | "draft-path" | "step-workspace" | "mastery";

export interface LandingStage {
  id: LandingStageId;
  title: string;
  description: string;
}

export const LANDING_STAGES: ReadonlyArray<LandingStage> = [
  {
    id: "intake",
    title: "Clarify goals in an Intake",
    description:
      "Answer a few focused questions about your starting baseline, weekly pace, and target depth. Kora compiles an Intake Brief before drafting a single Chapter.",
  },
  {
    id: "draft-path",
    title: "Verify the Draft Path before you start",
    description:
      "Inspect the linear or branching graph, review every Prerequisite, and let Kora verify external Resources so dead links are dropped before day one.",
  },
  {
    id: "step-workspace",
    title: "Study inside a focused Step workspace",
    description:
      "Read the Study Brief and on-demand Study Guide in the main reading spine while asking the Step Tutor questions and keeping Markdown Notes beside you.",
  },
  {
    id: "mastery",
    title: "Prove understanding and keep what sticks",
    description:
      "Pass the scenario Quiz to earn a Completion and unlock dependent Chapters, then distill your Notes and Study Guides into a lasting Chapter Summary.",
  },
];

export interface LandingStarterTopic {
  title: string;
  summary: string;
}

export const LANDING_STARTER_TOPICS: ReadonlyArray<LandingStarterTopic> = [
  {
    title: "Web Application Security",
    summary: "HTTP boundaries, auth flows, threat modeling, and common exploit classes.",
  },
  {
    title: "Rust Systems Programming",
    summary: "Ownership, lifetimes, trait architecture, and memory-safe async concurrency.",
  },
  {
    title: "Kubernetes & Cloud Infrastructure",
    summary: "Container isolation, cluster scheduling, networking policies, and rollout safety.",
  },
  {
    title: "SQL & Database Internals",
    summary: "B-tree storage engines, query planners, MVCC isolation, and write-ahead logging.",
  },
];

export const LANDING_TITLE = "Kora — Structured AI learning Paths";

export const LANDING_DESCRIPTION =
  "Turn any topic into a structured AI learning Path with verified Resources, Study Guides, a private Tutor, Quizzes, and weekly Streaks.";

export interface LandingNavLink {
  href: string;
  label: string;
}

export const LANDING_NAV_LINKS: ReadonlyArray<LandingNavLink> = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#try-it", label: "Try it" },
  { href: "#why-kora", label: "Why Kora" },
];

export const HERO_PLACEHOLDER_EXAMPLES: ReadonlyArray<string> = [
  "Try: Music theory",
  "Try: Macroeconomics",
  "Try: Organic chemistry",
  "Try: Film photography",
  "Try: Japanese grammar",
  "Try: Machine learning",
];

export interface HeroFlowStep {
  label: string;
  detail: string;
}

export const HERO_FLOW_STEPS: ReadonlyArray<HeroFlowStep> = [
  {
    label: "Short Intake",
    detail: "Share your goal, background, and weekly pace.",
  },
  {
    label: "Verified Path",
    detail: "Chapters ordered cleanly with every link checked.",
  },
  {
    label: "Focused Steps",
    detail: "Study Guides, a private Tutor, and Notes.",
  },
  {
    label: "Weekly Streak",
    detail: "Pass Quizzes to unlock Chapters and progress.",
  },
];

export type LandingStageId = "shape-path" | "study-step" | "verify-recall";

export interface LandingStage {
  id: LandingStageId;
  title: string;
  description: string;
}

export const LANDING_STAGES: ReadonlyArray<LandingStage> = [
  {
    id: "shape-path",
    title: "Shape your Path in minutes",
    description:
      "Start with a short Intake conversation about what you know and how much time you have. Kora drafts your Chapters and Steps and checks every external link before you begin.",
  },
  {
    id: "study-step",
    title: "Study one Step at a time",
    description:
      "Open any unlocked Step for a tailored Study Guide, vetted reading and video links, a private Tutor you can ask anything, and a space for your own Notes.",
  },
  {
    id: "verify-recall",
    title: "Verify recall and stay steady",
    description:
      "Pass a short Quiz or tick off hands-on work to unlock the next Chapter. Completed Chapters compile into Summaries while your weekly Streak keeps your rhythm.",
  },
];

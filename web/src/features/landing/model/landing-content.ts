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

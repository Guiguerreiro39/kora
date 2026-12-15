export const STARTER_TOPICS = [
  "PostgreSQL query tuning",
  "Kubernetes security",
  "Distributed consensus",
  "TypeScript type systems",
  "Web application security",
] as const;

export const EXPERIENCE_OPTIONS = ["Beginner", "Intermediate", "Advanced"] as const;
export const PACE_OPTIONS = ["2–4h", "5–8h", "10h+"] as const;
export const FOCUS_OPTIONS = ["Hands-on", "Conceptual", "Balanced"] as const;

export const QUICK_REVISION_PROMPTS = [
  "Make it more hands-on",
  "Go deeper (more Chapters & Steps)",
  "Make it more compact",
  "Add a capstone Step",
  "Focus more on fundamentals",
] as const;

export type QuickRevisionChip =
  | {
      kind: "generate";
      label: string;
      instruction: string;
      structurePreference?: "linear" | "branching";
    }
  | {
      kind: "prefill";
      label: string;
      prefillText: string;
    };

export const LINEAR_QUICK_REVISION_CHIPS: readonly QuickRevisionChip[] = [
  {
    kind: "generate",
    label: "Split into parallel Branches",
    instruction:
      "Reorganize independent subjects into parallel Branches where prerequisites allow, keeping a clear prerequisite DAG",
    structurePreference: "branching",
  },
  {
    kind: "generate",
    label: "Make it more hands-on",
    instruction: "Make it more hands-on",
  },
  {
    kind: "generate",
    label: "Go deeper (more Chapters & Steps)",
    instruction: "Go deeper (more Chapters & Steps)",
  },
  {
    kind: "generate",
    label: "Make it more compact",
    instruction: "Make it more compact",
  },
  {
    kind: "generate",
    label: "Add a capstone Step",
    instruction: "Add a capstone Step",
  },
  {
    kind: "generate",
    label: "Focus more on fundamentals",
    instruction: "Focus more on fundamentals",
  },
];

export const BRANCHING_QUICK_REVISION_CHIPS: readonly QuickRevisionChip[] = [
  {
    kind: "generate",
    label: "Make it linear instead",
    instruction: "Flatten all Chapters into a strict sequential linear progression",
    structurePreference: "linear",
  },
  {
    kind: "prefill",
    label: "Add a parallel Branch",
    prefillText: "Add a parallel Branch covering ",
  },
  {
    kind: "generate",
    label: "Make it more hands-on",
    instruction: "Make it more hands-on",
  },
  {
    kind: "generate",
    label: "Go deeper (more Chapters & Steps)",
    instruction: "Go deeper (more Chapters & Steps)",
  },
  {
    kind: "generate",
    label: "Make it more compact",
    instruction: "Make it more compact",
  },
  {
    kind: "generate",
    label: "Focus more on fundamentals",
    instruction: "Focus more on fundamentals",
  },
];

export type ExperienceOption = (typeof EXPERIENCE_OPTIONS)[number];
export type PaceOption = (typeof PACE_OPTIONS)[number];
export type FocusOption = (typeof FOCUS_OPTIONS)[number];

export interface IntakeContextSelection {
  experience: ExperienceOption | null;
  pace: PaceOption | null;
  focus: FocusOption | null;
}

export const EMPTY_CONTEXT_SELECTION: IntakeContextSelection = {
  experience: null,
  pace: null,
  focus: null,
};

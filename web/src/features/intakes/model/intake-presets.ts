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
  "Shorten to 3 Chapters",
  "Add a capstone Step",
  "Focus more on fundamentals",
] as const;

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

export function composeContextReply(selection: IntakeContextSelection): string | null {
  const parts: string[] = [];
  if (selection.experience) {
    parts.push(`Experience: ${selection.experience}`);
  }
  if (selection.pace) {
    parts.push(`Weekly pace: ${selection.pace}`);
  }
  if (selection.focus) {
    parts.push(`Learning focus: ${selection.focus}`);
  }
  if (parts.length === 0) {
    return null;
  }
  return `${parts.join(". ")}.`;
}

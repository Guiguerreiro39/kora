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

export interface ParsedIntakeContext {
  experience: string | null;
  pace: string | null;
  focus: string | null;
  contextMessageId: string | null;
}

function normalizeLabelCase(value: string): string {
  const trimmed = value.trim().replace(/[.,;]+$/g, "");
  if (!trimmed) {
    return "";
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function stripContextDirectives(text: string): string {
  return text
    .replace(/\bexperience:\s*[^.\n]+\.?/gi, "")
    .replace(/\bweekly pace:\s*[^.\n]+\.?/gi, "")
    .replace(/\blearning focus:\s*[^.\n]+\.?/gi, "")
    .trim();
}

export function parseContextFromMessages(
  messages: ReadonlyArray<{ id?: string; role: string; content: string }>,
): ParsedIntakeContext {
  let experience: string | null = null;
  let pace: string | null = null;
  let focus: string | null = null;
  let contextMessageId: string | null = null;

  for (const msg of messages) {
    const content = msg.content;

    if (msg.role === "user") {
      const expMatch = content.match(/\bexperience:\s*([^.\n]+)/i);
      const paceMatch = content.match(/\bweekly pace:\s*([^.\n]+)/i);
      const focusMatch = content.match(/\blearning focus:\s*([^.\n]+)/i);

      if (expMatch?.[1] && !experience) {
        experience = normalizeLabelCase(expMatch[1]);
      }
      if (paceMatch?.[1] && !pace) {
        pace = paceMatch[1].trim().replace(/[.,;]+$/g, "");
      }
      if (focusMatch?.[1] && !focus) {
        focus = normalizeLabelCase(focusMatch[1]);
      }

      if (
        !contextMessageId &&
        (expMatch || paceMatch || focusMatch) &&
        stripContextDirectives(content).length === 0
      ) {
        contextMessageId = msg.id ?? null;
      }
    } else if (msg.role === "assistant") {
      const expTailored = content.match(/\b(beginner|intermediate|advanced)\s+experience\b/i);
      const paceTailored = content.match(/\b(\d+\s*[–-]\s*\d+h|\d+h\+)\s+per\s+week\b/i);
      const focusTailored = content.match(/\b(hands-on|conceptual|balanced)\s+focus\b/i);

      if (expTailored?.[1] && !experience) {
        experience = normalizeLabelCase(expTailored[1]);
      }
      if (paceTailored?.[1] && !pace) {
        pace = paceTailored[1].trim();
      }
      if (focusTailored?.[1] && !focus) {
        focus = normalizeLabelCase(focusTailored[1]);
      }
    }
  }

  return {
    experience,
    pace,
    focus,
    contextMessageId,
  };
}

export function hasParsedContext(ctx: ParsedIntakeContext): boolean {
  return Boolean(ctx.experience || ctx.pace || ctx.focus);
}

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SlugSchema = z.string().regex(SLUG_REGEX, "Must be a lowercase slug (a-z, 0-9, single hyphens)");

const PhaseIdSchema = SlugSchema.brand<"PhaseId">();
const StepIdSchema = SlugSchema.brand<"StepId">();
const BadgeIdSchema = SlugSchema.brand<"BadgeId">();

const ResourceSchema = z.strictObject({
  title: z.string(),
  url: z.url({ protocol: /^https?$/, error: "Must be an http(s) URL" }),
});

const StepSchema = z.strictObject({
  id: StepIdSchema,
  title: z.string(),
  xp: z.number().int().min(1).max(1000),
  resources: z.array(ResourceSchema),
});

const PhaseSchema = z.strictObject({
  id: PhaseIdSchema,
  title: z.string(),
  months: z.string(),
  steps: z.array(StepSchema).min(1, "A Phase needs at least one Step"),
});

const BadgeRuleSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("firstCompletion"),
  }),
  z.strictObject({
    kind: z.literal("phaseComplete"),
    phaseId: PhaseIdSchema,
  }),
  z.strictObject({
    kind: z.literal("stepComplete"),
    stepId: StepIdSchema,
  }),
]);

const BadgeGlyphSchema = z.enum(["numeral", "flag", "award", "bug", "pen"]);

const BadgeDefSchema = z.strictObject({
  id: BadgeIdSchema,
  name: z.string(),
  description: z.string(),
  glyph: BadgeGlyphSchema,
  rule: BadgeRuleSchema,
});

export const RoadmapFileSchema = z.strictObject({
  phases: z.array(PhaseSchema).min(1),
  badges: z.array(BadgeDefSchema),
}).superRefine((roadmap, ctx) => {
  const seenIds = new Set<string>();
  const phaseIds = new Set<string>();
  const stepIds = new Set<string>();

  const recordId = (id: string, path: Array<string | number>) => {
    if (seenIds.has(id)) {
      ctx.addIssue({
        code: "custom",
        path,
        message: `Duplicate id "${id}"`,
      });
      return;
    }
    seenIds.add(id);
  };

  for (const [phaseIndex, phase] of roadmap.phases.entries()) {
    recordId(phase.id, ["phases", phaseIndex, "id"]);
    phaseIds.add(phase.id);

    for (const [stepIndex, step] of phase.steps.entries()) {
      recordId(step.id, ["phases", phaseIndex, "steps", stepIndex, "id"]);
      stepIds.add(step.id);
    }
  }

  for (const [badgeIndex, badge] of roadmap.badges.entries()) {
    recordId(badge.id, ["badges", badgeIndex, "id"]);
  }

  for (const [badgeIndex, badge] of roadmap.badges.entries()) {
    if (badge.rule.kind === "phaseComplete" && !phaseIds.has(badge.rule.phaseId)) {
      ctx.addIssue({
        code: "custom",
        path: ["badges", badgeIndex, "rule", "phaseId"],
        message: `Unknown Phase id "${badge.rule.phaseId}"`,
      });
    }
    else if (badge.rule.kind === "stepComplete" && !stepIds.has(badge.rule.stepId)) {
      ctx.addIssue({
        code: "custom",
        path: ["badges", badgeIndex, "rule", "stepId"],
        message: `Unknown Step id "${badge.rule.stepId}"`,
      });
    }
  }
});

export type PhaseId = z.infer<typeof PhaseIdSchema>;
export type StepId = z.infer<typeof StepIdSchema>;
export type BadgeId = z.infer<typeof BadgeIdSchema>;
export type Resource = z.infer<typeof ResourceSchema>;
export type Step = z.infer<typeof StepSchema>;
export type Phase = z.infer<typeof PhaseSchema>;
export type BadgeRule = z.infer<typeof BadgeRuleSchema>;
export type BadgeDef = z.infer<typeof BadgeDefSchema>;
export type Roadmap = z.infer<typeof RoadmapFileSchema>;

function formatIssue(issue: z.core.$ZodIssue): string {
  const location = issue.path.length > 0 ? issue.path.map(String).join(".") : "<root>";
  return `${location}: ${issue.message}`;
}

export class RoadmapValidationError extends Error {
  readonly issues: z.core.$ZodIssue[];

  constructor(issues: z.core.$ZodIssue[], source?: string) {
    const header = source ? `Invalid roadmap (${source}):` : "Invalid roadmap:";
    super(`${header}\n${issues.map(formatIssue).join("\n")}`);
    this.name = "RoadmapValidationError";
    this.issues = issues;
  }
}

export function parseRoadmap(json: unknown): Roadmap {
  const result = RoadmapFileSchema.safeParse(json);
  if (!result.success) {
    throw new RoadmapValidationError(result.error.issues);
  }
  return result.data;
}

export function loadRoadmap(filePath: string): Roadmap {
  const resolvedPath = path.resolve(filePath);
  const rawText = readFileSync(resolvedPath, "utf8");

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  }
  catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Invalid roadmap file ${resolvedPath}: ${message}`, { cause });
  }

  try {
    return parseRoadmap(parsed);
  }
  catch (error) {
    if (error instanceof RoadmapValidationError) {
      throw new RoadmapValidationError(error.issues, resolvedPath);
    }
    throw error;
  }
}

import { z } from "@hono/zod-openapi";

export const ResourceViewSchema = z.object({
  title: z.string(),
  url: z.string(),
  domain: z.string(),
}).openapi("ResourceView");

export const StepViewSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  xp: z.number().int(),
  resources: z.array(ResourceViewSchema),
  completedAt: z.iso.datetime().nullable(),
}).openapi("StepView");

export const PhaseViewSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  months: z.string(),
  xpTotal: z.number().int(),
  done: z.number().int(),
  total: z.number().int(),
  isCurrent: z.boolean(),
  steps: z.array(StepViewSchema),
}).openapi("PhaseView");

export const ProgressTotalsSchema = z.object({
  xp: z.number().int(),
  done: z.number().int(),
  total: z.number().int(),
}).openapi("ProgressTotals");

export const CurrentStepSchema = z.object({
  phaseId: z.string(),
  stepId: z.string(),
}).openapi("CurrentStep");

export const StreakWeekSchema = z.object({
  weekStart: z.string(),
  counted: z.boolean(),
}).openapi("StreakWeek");

export const StreakViewSchema = z.object({
  current: z.number().int(),
  longest: z.number().int(),
  thisWeekCounted: z.boolean(),
  weekClosesAt: z.string(),
  weeks: z.array(StreakWeekSchema),
}).openapi("StreakView");

export const BadgeProgressSchema = z.object({
  done: z.number().int(),
  total: z.number().int(),
}).openapi("BadgeProgress");

export const BadgeRuleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("firstCompletion"),
  }),
  z.object({
    kind: z.literal("phaseComplete"),
    phaseId: z.string(),
  }),
  z.object({
    kind: z.literal("stepComplete"),
    stepId: z.string(),
  }),
]).openapi("BadgeRule");

export const BadgeViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  glyph: z.enum(["numeral", "flag", "award", "bug", "pen"]),
  rule: BadgeRuleSchema,
  ruleLabel: z.string(),
  earnedAt: z.iso.datetime().nullable(),
  progress: z.union([BadgeProgressSchema, z.null()]),
}).openapi("BadgeView");

export const ProgressViewSchema = z.object({
  phases: z.array(PhaseViewSchema),
  totals: ProgressTotalsSchema,
  current: z.union([CurrentStepSchema, z.null()]),
  streak: StreakViewSchema,
  badges: z.array(BadgeViewSchema),
}).openapi("ProgressView");

export const CompletionParamsSchema = z.object({
  stepId: z.string().min(1),
});

const MIN_COMPLETED_AT_MS = Date.UTC(2020, 0, 1);

export const PutCompletionBodySchema = z.object({
  completedAt: z.iso.datetime({ offset: true }).refine(
    value => Date.parse(value) >= MIN_COMPLETED_AT_MS,
    { message: "completedAt must be on or after 2020-01-01T00:00:00Z" },
  ).optional(),
});

export const CompletionResultSchema = z.object({
  view: ProgressViewSchema,
  xpDelta: z.number().int(),
  newlyEarnedBadgeIds: z.array(z.string()),
  streakChanged: z.boolean(),
}).openapi("CompletionResult");

export type ProgressViewDto = z.infer<typeof ProgressViewSchema>;
export type PutCompletionBodyDto = z.infer<typeof PutCompletionBodySchema>;
export type CompletionResultDto = z.infer<typeof CompletionResultSchema>;

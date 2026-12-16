import { z } from "@hono/zod-openapi";

export const PathStatusSchema = z.enum(["active", "archived"]).openapi("PathStatus");
export const StepCompletionModeSchema = z.enum(["quiz", "manual"]).openapi("StepCompletionMode");
export const CompletionMethodSchema = z.enum(["quiz", "manual", "override"]).openapi("CompletionMethod");
export const StepLockStateSchema = z.enum(["unlocked", "locked"]).openapi("StepLockState");
export const ChapterLockStateSchema = z.enum(["unlocked", "locked"]).openapi("ChapterLockState");

export const ResourceViewSchema = z.object({
  id: z.string(),
  orderIndex: z.number().int(),
  title: z.string(),
  url: z.string(),
  kind: z.string(),
  domain: z.string(),
  ogImageUrl: z.string().nullable(),
}).openapi("ResourceView");

export const StepViewSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  orderIndex: z.number().int(),
  title: z.string(),
  studyBriefMarkdown: z.string(),
  xp: z.number().int(),
  completionMode: StepCompletionModeSchema,
  lockState: StepLockStateSchema,
  resources: z.array(ResourceViewSchema),
  completedAt: z.iso.datetime().nullable(),
  completionMethod: z.union([CompletionMethodSchema, z.null()]),
}).openapi("StepView");

export const ChapterReferenceSchema = z.object({
  id: z.string(),
  title: z.string(),
}).openapi("ChapterReference");

export const ChapterPrerequisiteSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  completed: z.boolean(),
}).openapi("ChapterPrerequisiteSummary");

export const StepChapterTransitionKindSchema = z.enum([
  "fork",
  "waiting_on_prerequisites",
  "other_branches_open",
  "path_complete",
]).openapi("StepChapterTransitionKind");

export const StepChapterTransitionSchema = z.object({
  kind: StepChapterTransitionKindSchema,
  chapters: z.array(ChapterReferenceSchema),
  targetChapters: z.array(ChapterReferenceSchema).optional(),
}).openapi("StepChapterTransition");

export const StepNavigationLinkSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  chapterId: z.string(),
  chapterNumber: z.number().int(),
  chapterTitle: z.string(),
  title: z.string(),
}).openapi("StepNavigationLink");

export const StepChapterSummarySchema = z.object({
  id: z.string(),
  number: z.number().int(),
  totalChapters: z.number().int(),
  title: z.string(),
  description: z.string(),
  done: z.number().int(),
  total: z.number().int(),
  lockState: ChapterLockStateSchema,
  prerequisiteChapterIds: z.array(z.string()),
  prerequisites: z.array(ChapterPrerequisiteSummarySchema),
}).openapi("StepChapterSummary");

export const ChapterViewSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  orderIndex: z.number().int(),
  title: z.string(),
  description: z.string(),
  xpTotal: z.number().int(),
  done: z.number().int(),
  total: z.number().int(),
  isCurrent: z.boolean(),
  lockState: ChapterLockStateSchema,
  prerequisiteChapterIds: z.array(z.string()),
  summaryGeneratedAt: z.iso.datetime().nullable(),
  steps: z.array(StepViewSchema),
}).openapi("ChapterView");

export const PathTotalsSchema = z.object({
  xp: z.number().int(),
  xpTotal: z.number().int(),
  done: z.number().int(),
  total: z.number().int(),
}).openapi("PathTotals");

export const LearnerTotalsSchema = z.object({
  xp: z.number().int(),
  activePathCount: z.number().int(),
  archivedPathCount: z.number().int(),
}).openapi("LearnerTotals");

export const CurrentStepSchema = z.object({
  chapterId: z.string(),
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
    kind: z.literal("chapterComplete"),
    chapterId: z.string(),
  }),
  z.object({
    kind: z.literal("pathComplete"),
  }),
]).openapi("BadgeRule");

export const BadgeViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  glyph: z.enum(["numeral", "flag", "award"]),
  rule: BadgeRuleSchema,
  ruleLabel: z.string(),
  earnedAt: z.iso.datetime().nullable(),
  progress: z.union([BadgeProgressSchema, z.null()]),
}).openapi("BadgeView");

export const PathMetadataViewSchema = z.object({
  id: z.string(),
  intakeId: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  status: PathStatusSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).openapi("PathMetadataView");

export const PathSummaryViewSchema = PathMetadataViewSchema.extend({
  done: z.number().int(),
  total: z.number().int(),
  xp: z.number().int(),
  xpTotal: z.number().int(),
  chapterCount: z.number().int(),
  currentStepTitle: z.string().nullable(),
  openBranchCount: z.number().int(),
}).openapi("PathSummaryView");

export const PathListViewSchema = z.object({
  paths: z.array(PathSummaryViewSchema),
  totals: LearnerTotalsSchema,
  streak: StreakViewSchema,
}).openapi("PathListView");

export const PathProgressViewSchema = z.object({
  path: PathMetadataViewSchema,
  chapters: z.array(ChapterViewSchema),
  totals: PathTotalsSchema,
  learnerTotals: LearnerTotalsSchema,
  current: z.union([CurrentStepSchema, z.null()]),
  activeFrontiers: z.array(CurrentStepSchema),
  streak: StreakViewSchema,
  badges: z.array(BadgeViewSchema),
}).openapi("PathProgressView");

export const StepDetailViewSchema = z.object({
  path: PathMetadataViewSchema,
  chapter: StepChapterSummarySchema,
  step: StepViewSchema,
  studyGuideMarkdown: z.string().nullable(),
  studyGuideGeneratedAt: z.iso.datetime().nullable(),
  previousStep: z.union([StepNavigationLinkSchema, z.null()]),
  nextStep: z.union([StepNavigationLinkSchema, z.null()]),
  chapterTransition: z.union([StepChapterTransitionSchema, z.null()]),
}).openapi("StepDetailView");

export const ListPathsQuerySchema = z.object({
  status: z.enum(["active", "archived", "all"]).optional(),
});

export const PathIdParamsSchema = z.object({
  pathId: z.string().min(1),
});

export const StepDetailParamsSchema = z.object({
  pathId: z.string().min(1),
  stepId: z.string().min(1),
});

export const StepResourceParamsSchema = z.object({
  stepId: z.string().min(1),
});

export const DeleteStepResourceParamsSchema = z.object({
  stepId: z.string().min(1),
  resourceId: z.string().min(1),
});

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  }
  catch {
    return false;
  }
}

export const CreateResourceBodySchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  url: z.string().trim().min(1, "URL is required").max(2048).refine(
    isValidHttpsUrl,
    { message: "URL must be a valid https:// address" },
  ),
  kind: z.string().trim().min(1).max(40).optional(),
}).openapi("CreateResourceBody");

export const DeletedResourceSchema = z.object({
  id: z.string(),
  deleted: z.literal(true),
}).openapi("DeletedResource");

export const PatchPathBodySchema = z.object({
  status: PathStatusSchema.optional(),
}).refine(
  data => data.status !== undefined,
  { message: "At least one field must be provided" },
);

export const DeletePathResultSchema = z.object({
  deletedPathId: z.string(),
  totals: LearnerTotalsSchema,
  streak: StreakViewSchema,
}).openapi("DeletePathResult");

export const CompletionParamsSchema = z.object({
  stepId: z.string().min(1),
});

const MIN_COMPLETED_AT_MS = Date.UTC(2020, 0, 1);

export const PutCompletionBodySchema = z.object({
  completedAt: z.iso.datetime({ offset: true }).refine(
    value => Date.parse(value) >= MIN_COMPLETED_AT_MS,
    { message: "completedAt must be on or after 2020-01-01T00:00:00Z" },
  ).optional(),
  override: z.boolean().optional(),
});

export const CompletionResultSchema = z.object({
  view: PathProgressViewSchema,
  xpDelta: z.number().int(),
  newlyEarnedBadgeIds: z.array(z.string()),
  streakChanged: z.boolean(),
}).openapi("CompletionResult");

export const HomeTotalsSchema = LearnerTotalsSchema.extend({
  activeStepsDone: z.number().int(),
  activeStepsTotal: z.number().int(),
  activeBadgesEarned: z.number().int(),
  activeBadgesTotal: z.number().int(),
  stepsCompletedThisWeek: z.number().int(),
}).openapi("HomeTotals");

export const HomePathSummaryViewSchema = PathSummaryViewSchema.extend({
  lastActivityAt: z.iso.datetime(),
}).openapi("HomePathSummaryView");

export const HomeContinueStudyingViewSchema = z.object({
  pathId: z.string(),
  pathTitle: z.string(),
  chapterId: z.string(),
  chapterTitle: z.string(),
  chapterDone: z.number().int(),
  chapterTotal: z.number().int(),
  stepId: z.string(),
  stepNumber: z.number().int(),
  stepTitle: z.string(),
  studyBriefMarkdown: z.string(),
  xp: z.number().int(),
  completionMode: StepCompletionModeSchema,
  openBranchCount: z.number().int(),
}).openapi("HomeContinueStudyingView");

export const HomeClosestBadgeViewSchema = z.object({
  pathId: z.string(),
  pathTitle: z.string(),
  chapterNumber: z.number().int().nullable(),
  badge: BadgeViewSchema,
}).openapi("HomeClosestBadgeView");

export const HomeRecentActivityItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("completed_step"),
    pathId: z.string(),
    pathTitle: z.string(),
    stepId: z.string(),
    stepTitle: z.string(),
    method: CompletionMethodSchema,
    xp: z.number().int(),
    occurredAt: z.iso.datetime(),
  }),
  z.object({
    kind: z.literal("earned_badge"),
    pathId: z.string(),
    pathTitle: z.string(),
    badgeId: z.string(),
    badgeTitle: z.string(),
    occurredAt: z.iso.datetime(),
  }),
  z.object({
    kind: z.literal("updated_note"),
    pathId: z.string(),
    pathTitle: z.string(),
    stepId: z.string(),
    stepTitle: z.string(),
    occurredAt: z.iso.datetime(),
  }),
  z.object({
    kind: z.literal("failed_quiz"),
    pathId: z.string(),
    pathTitle: z.string(),
    stepId: z.string(),
    stepTitle: z.string(),
    scorePercent: z.number().int(),
    occurredAt: z.iso.datetime(),
  }),
]).openapi("HomeRecentActivityItem");

export const HomeFailedQuizAttentionItemSchema = z.object({
  pathId: z.string(),
  pathTitle: z.string(),
  stepId: z.string(),
  stepTitle: z.string(),
  lastScorePercent: z.number().int(),
  attemptedAt: z.iso.datetime(),
}).openapi("HomeFailedQuizAttentionItem");

export const HomePendingChapterSummaryAttentionItemSchema = z.object({
  pathId: z.string(),
  pathTitle: z.string(),
  chapterId: z.string(),
  chapterTitle: z.string(),
  completedAt: z.iso.datetime(),
}).openapi("HomePendingChapterSummaryAttentionItem");

export const HomeAttentionViewSchema = z.object({
  failedQuizzes: z.array(HomeFailedQuizAttentionItemSchema),
  pendingChapterSummaries: z.array(HomePendingChapterSummaryAttentionItemSchema),
}).openapi("HomeAttentionView");

export const HomeViewSchema = z.object({
  totals: HomeTotalsSchema,
  streak: StreakViewSchema,
  paths: z.array(HomePathSummaryViewSchema),
  continueStudying: z.union([HomeContinueStudyingViewSchema, z.null()]),
  allActivePathsComplete: z.boolean(),
  closestBadge: z.union([HomeClosestBadgeViewSchema, z.null()]),
  attention: HomeAttentionViewSchema,
  recentActivity: z.array(HomeRecentActivityItemSchema),
}).openapi("HomeView");

export type PathListViewDto = z.infer<typeof PathListViewSchema>;
export type PathProgressViewDto = z.infer<typeof PathProgressViewSchema>;
export type StepDetailViewDto = z.infer<typeof StepDetailViewSchema>;
export type PatchPathBodyDto = z.infer<typeof PatchPathBodySchema>;
export type DeletePathResultDto = z.infer<typeof DeletePathResultSchema>;
export type PutCompletionBodyDto = z.infer<typeof PutCompletionBodySchema>;
export type CompletionResultDto = z.infer<typeof CompletionResultSchema>;
export type HomeViewDto = z.infer<typeof HomeViewSchema>;

export type PathStatus = "active" | "archived";
export type StepCompletionMode = "quiz" | "manual";
export type CompletionMethod = "quiz" | "manual" | "override";
export type LockState = "unlocked" | "locked";
export type StepLockState = LockState;
export type ChapterLockState = LockState;

export interface ResourceRecord {
  id: string;
  orderIndex: number;
  title: string;
  url: string;
  kind: string;
  ogImageUrl: string | null;
}

export interface StepRecord {
  id: string;
  orderIndex: number;
  title: string;
  studyBriefMarkdown: string;
  studyGuideMarkdown?: string | null;
  studyGuideGeneratedAt?: Date | null;
  xp: number;
  completionMode: StepCompletionMode;
  resources: ResourceRecord[];
}

export interface ChapterRecord {
  id: string;
  orderIndex: number;
  title: string;
  description: string;
  summaryMarkdown?: string | null;
  summaryGeneratedAt?: Date | null;
  prerequisiteChapterIds: string[];
  steps: StepRecord[];
}

export interface PathRecord {
  id: string;
  learnerId: string;
  intakeId?: string | null;
  title: string;
  description: string;
  status: PathStatus;
  createdAt: Date;
  updatedAt: Date;
  chapters: ChapterRecord[];
}

export interface CompletionRecord {
  learnerId: string;
  stepId: string;
  method: CompletionMethod;
  completedAt: Date;
}

export interface ResourceView {
  id: string;
  orderIndex: number;
  title: string;
  url: string;
  kind: string;
  domain: string;
  ogImageUrl: string | null;
}

export interface StepView {
  id: string;
  number: number;
  orderIndex: number;
  title: string;
  studyBriefMarkdown: string;
  xp: number;
  completionMode: StepCompletionMode;
  lockState: StepLockState;
  resources: ResourceView[];
  completedAt: string | null;
  completionMethod: CompletionMethod | null;
}

export interface ChapterReference {
  id: string;
  title: string;
}

export interface ChapterPrerequisiteSummary {
  id: string;
  title: string;
  completed: boolean;
}

export type StepChapterTransitionKind
  = | "fork"
    | "waiting_on_prerequisites"
    | "other_branches_open"
    | "path_complete";

export interface StepChapterTransition {
  kind: StepChapterTransitionKind;
  chapters: ChapterReference[];
  targetChapters?: ChapterReference[];
}

export interface StepNavigationLink {
  id: string;
  number: number;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  title: string;
}

export interface StepChapterSummary {
  id: string;
  number: number;
  totalChapters: number;
  title: string;
  description: string;
  done: number;
  total: number;
  lockState: ChapterLockState;
  prerequisiteChapterIds: string[];
  prerequisites: ChapterPrerequisiteSummary[];
}

export interface StepDetailView {
  path: PathMetadataView;
  chapter: StepChapterSummary;
  step: StepView;
  studyGuideMarkdown: string | null;
  studyGuideGeneratedAt: string | null;
  previousStep: StepNavigationLink | null;
  nextStep: StepNavigationLink | null;
  chapterTransition: StepChapterTransition | null;
}

export interface ChapterView {
  id: string;
  number: number;
  orderIndex: number;
  title: string;
  description: string;
  xpTotal: number;
  done: number;
  total: number;
  isCurrent: boolean;
  lockState: ChapterLockState;
  prerequisiteChapterIds: string[];
  summaryGeneratedAt: string | null;
  steps: StepView[];
}

export interface PathTotals {
  xp: number;
  xpTotal: number;
  done: number;
  total: number;
}

export interface LearnerTotals {
  xp: number;
  activePathCount: number;
  archivedPathCount: number;
}

export interface CurrentStep {
  chapterId: string;
  stepId: string;
}

export interface StreakWeek {
  weekStart: string;
  counted: boolean;
}

export interface StreakView {
  current: number;
  longest: number;
  thisWeekCounted: boolean;
  weekClosesAt: string;
  weeks: StreakWeek[];
}

export interface BadgeProgress {
  done: number;
  total: number;
}

export type BadgeGlyph = "numeral" | "flag" | "award";

export type BadgeRule
  = | { kind: "firstCompletion" }
    | { kind: "chapterComplete"; chapterId: string }
    | { kind: "pathComplete" };

export interface BadgeView {
  id: string;
  name: string;
  description: string;
  glyph: BadgeGlyph;
  rule: BadgeRule;
  ruleLabel: string;
  earnedAt: string | null;
  progress: BadgeProgress | null;
}

export interface PathMetadataView {
  id: string;
  intakeId: string | null;
  title: string;
  description: string;
  status: PathStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PathSummaryView extends PathMetadataView {
  done: number;
  total: number;
  xp: number;
  xpTotal: number;
  chapterCount: number;
  currentStepTitle: string | null;
  openBranchCount: number;
}

export interface PathListView {
  paths: PathSummaryView[];
  totals: LearnerTotals;
  streak: StreakView;
}

export interface PathProgressView {
  path: PathMetadataView;
  chapters: ChapterView[];
  totals: PathTotals;
  learnerTotals: LearnerTotals;
  current: CurrentStep | null;
  activeFrontiers: CurrentStep[];
  streak: StreakView;
  badges: BadgeView[];
}

export interface LearnerFailedQuizAttempt {
  id: string;
  stepId: string;
  scorePercent: number;
  createdAt: Date;
}

export interface LatestQuizAttemptRecord {
  scorePercent: number;
  passed: boolean;
  createdAt: Date;
}

export interface LearnerActivityTimestamps {
  noteUpdatedAtByStepId: ReadonlyMap<string, Date>;
  quizAttemptCreatedAtByStepId: ReadonlyMap<string, Date>;
  latestQuizAttemptByStepId: ReadonlyMap<string, LatestQuizAttemptRecord>;
  tutorMessageCreatedAtByStepId: ReadonlyMap<string, Date>;
  failedQuizAttempts: readonly LearnerFailedQuizAttempt[];
}

export interface HomeTotals extends LearnerTotals {
  activeStepsDone: number;
  activeStepsTotal: number;
  activeBadgesEarned: number;
  activeBadgesTotal: number;
  stepsCompletedThisWeek: number;
}

export interface HomePathSummaryView extends PathSummaryView {
  lastActivityAt: string;
}

export interface HomeContinueStudyingView {
  pathId: string;
  pathTitle: string;
  chapterId: string;
  chapterTitle: string;
  chapterDone: number;
  chapterTotal: number;
  stepId: string;
  stepNumber: number;
  stepTitle: string;
  studyBriefMarkdown: string;
  xp: number;
  completionMode: StepCompletionMode;
  openBranchCount: number;
}

export interface HomeClosestBadgeView {
  pathId: string;
  pathTitle: string;
  chapterNumber: number | null;
  badge: BadgeView;
}

export type HomeRecentActivityItem
  = | {
    kind: "completed_step";
    pathId: string;
    pathTitle: string;
    stepId: string;
    stepTitle: string;
    method: CompletionMethod;
    xp: number;
    occurredAt: string;
  }
  | {
    kind: "earned_badge";
    pathId: string;
    pathTitle: string;
    badgeId: string;
    badgeTitle: string;
    occurredAt: string;
  }
  | {
    kind: "updated_note";
    pathId: string;
    pathTitle: string;
    stepId: string;
    stepTitle: string;
    occurredAt: string;
  }
  | {
    kind: "failed_quiz";
    pathId: string;
    pathTitle: string;
    stepId: string;
    stepTitle: string;
    scorePercent: number;
    occurredAt: string;
  };

export interface HomeFailedQuizAttentionItem {
  pathId: string;
  pathTitle: string;
  stepId: string;
  stepTitle: string;
  lastScorePercent: number;
  attemptedAt: string;
}

export interface HomePendingChapterSummaryAttentionItem {
  pathId: string;
  pathTitle: string;
  chapterId: string;
  chapterTitle: string;
  completedAt: string;
}

export interface HomeAttentionView {
  failedQuizzes: HomeFailedQuizAttentionItem[];
  pendingChapterSummaries: HomePendingChapterSummaryAttentionItem[];
}

export interface HomeView {
  totals: HomeTotals;
  streak: StreakView;
  paths: HomePathSummaryView[];
  continueStudying: HomeContinueStudyingView | null;
  allActivePathsComplete: boolean;
  closestBadge: HomeClosestBadgeView | null;
  attention: HomeAttentionView;
  recentActivity: HomeRecentActivityItem[];
}

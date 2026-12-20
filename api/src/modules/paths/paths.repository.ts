import type {
  CompletionMethod,
  CompletionRecord,
  LearnerActivityTimestamps,
  PathRecord,
  PathStatus,
  ResourceRecord,
  StepCompletionMode,
} from "./domain/types";

export interface AddCustomResourceInput {
  title: string;
  url: string;
  kind: string;
  ogImageUrl?: string | null;
}

export interface CreateResourceInput {
  id?: string;
  orderIndex: number;
  title: string;
  url: string;
  kind: string;
  ogImageUrl?: string | null;
}

export interface CreateStepInput {
  id?: string;
  orderIndex: number;
  title: string;
  studyBriefMarkdown: string;
  xp: number;
  completionMode: StepCompletionMode;
  resources: readonly CreateResourceInput[];
}

export interface CreateChapterInput {
  id?: string;
  key?: string;
  orderIndex: number;
  title: string;
  description: string;
  prerequisiteChapterIds?: readonly string[];
  prerequisiteKeys?: readonly string[];
  steps: readonly CreateStepInput[];
}

export interface CreatePathInput {
  id?: string;
  learnerId: string;
  intakeId?: string | null;
  title: string;
  description: string;
  status?: PathStatus;
  chapters: readonly CreateChapterInput[];
}

export interface StepOwnership {
  stepId: string;
  chapterId: string;
  pathId: string;
  learnerId: string;
  completionMode: StepCompletionMode;
}

export interface PathRepository {
  listByLearner: (learnerId: string) => Promise<PathRecord[]>;
  findByIdForLearner: (learnerId: string, pathId: string) => Promise<PathRecord | null>;
  findStepForLearner: (learnerId: string, stepId: string) => Promise<StepOwnership | null>;
  create: (input: CreatePathInput) => Promise<PathRecord>;
  updateStatusForLearner: (
    learnerId: string,
    pathId: string,
    status: PathStatus,
  ) => Promise<boolean>;
  deleteForLearner: (learnerId: string, pathId: string) => Promise<boolean>;
  listCompletionsByLearner: (learnerId: string) => Promise<CompletionRecord[]>;
  upsertCompletion: (
    learnerId: string,
    stepId: string,
    completedAt: Date,
    method?: CompletionMethod,
  ) => Promise<boolean>;
  removeCompletion: (learnerId: string, stepId: string) => Promise<void>;
  addResourceForLearner: (
    learnerId: string,
    stepId: string,
    input: AddCustomResourceInput,
  ) => Promise<ResourceRecord | null>;
  deleteResourceForLearner: (
    learnerId: string,
    stepId: string,
    resourceId: string,
  ) => Promise<boolean>;
  listLearnerActivityTimestamps: (learnerId: string) => Promise<LearnerActivityTimestamps>;
}

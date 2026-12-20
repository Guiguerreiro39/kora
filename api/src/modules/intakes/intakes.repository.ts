import type {
  BlueprintRetryReason,
  ChapterRepairReason,
  GenerationChapterStatus,
  IntakeGenerationChapterProgress,
  IntakeGenerationProgress,
} from "@/core/intake-generation-progress";
import type { DraftPath, IntakeBrief, IntakeBriefPatch } from "@/core/ports/ai.port";

export type {
  BlueprintRetryReason,
  ChapterRepairReason,
  GenerationChapterStatus,
  IntakeGenerationChapterProgress,
  IntakeGenerationProgress,
};

export type IntakeStatus = "in_progress" | "completed" | "discarded";
export type IntakeGenerationStatus = "idle" | "generating" | "failed";
export type IntakeGenerationStage = "planning_blueprint" | "expanding_chapters" | "verifying_resources" | "repairing_chapters";
export type IntakeMessageRole = "user" | "assistant";

export interface IntakeMessageRecord {
  id: string;
  intakeId: string;
  role: IntakeMessageRole;
  content: string;
  orderIndex: number;
  createdAt: Date;
}

export interface IntakeRecord {
  id: string;
  learnerId: string;
  topic: string;
  status: IntakeStatus;
  brief: IntakeBrief | null;
  draftPath: DraftPath | null;
  generationStatus: IntakeGenerationStatus;
  generationStage: IntakeGenerationStage | null;
  generationChaptersCompleted: number | null;
  generationChaptersTotal: number | null;
  generationProgress: IntakeGenerationProgress | null;
  generationAttempts: number;
  generationError: string | null;
  generationStartedAt: Date | null;
  messages: IntakeMessageRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateIntakeInput {
  learnerId: string;
  topic: string;
  brief: IntakeBrief;
}

export interface StartGenerationInput {
  learnerId: string;
  intakeId: string;
  startedAt?: Date;
  getStartedAt?: () => Date;
  maxConcurrentForLearner: number;
  brief?: IntakeBrief;
}

export interface UpdateGenerationProgressInput {
  stage: IntakeGenerationStage;
  chaptersCompleted: number | null;
  chaptersTotal: number | null;
  progress?: IntakeGenerationProgress | null;
  expectedStartedAt: Date;
}

export interface RecoverStaleGenerationsInput {
  learnerId?: string;
  staleBefore?: Date;
  errorMessage: string;
  now?: Date;
}

export interface StartPathTransactionInput {
  learnerId: string;
  intakeId: string;
  draftPath: DraftPath;
}

export interface StartPathTransactionResult {
  pathId: string;
  intakeId: string;
  title: string;
  description: string;
}

export interface IntakeRepository {
  create: (input: CreateIntakeInput) => Promise<IntakeRecord>;
  findByIdForLearner: (learnerId: string, intakeId: string) => Promise<IntakeRecord | null>;
  listByLearner: (learnerId: string, status?: IntakeStatus) => Promise<IntakeRecord[]>;
  updateTopic: (learnerId: string, intakeId: string, topic: string) => Promise<void>;
  updateBrief: (learnerId: string, intakeId: string, brief: IntakeBrief) => Promise<IntakeRecord | null>;
  patchBrief: (learnerId: string, intakeId: string, patch: IntakeBriefPatch) => Promise<IntakeRecord | null>;
  appendMessage: (
    intakeId: string,
    role: IntakeMessageRole,
    content: string,
  ) => Promise<IntakeMessageRecord>;
  appendMessages: (
    intakeId: string,
    messages: ReadonlyArray<{ role: IntakeMessageRole; content: string }>,
  ) => Promise<IntakeMessageRecord[]>;
  appendOpenerMessageIfEmpty: (
    intakeId: string,
    content: string,
  ) => Promise<IntakeMessageRecord | null>;
  saveDraftPath: (
    learnerId: string,
    intakeId: string,
    draftPath: DraftPath,
  ) => Promise<IntakeRecord | null>;
  startGeneration: (input: StartGenerationInput) => Promise<IntakeRecord | null>;
  updateGenerationAttempt: (
    intakeId: string,
    attempts: number,
    progress: IntakeGenerationProgress | null | undefined,
    expectedStartedAt: Date,
  ) => Promise<void>;
  updateGenerationProgress: (intakeId: string, progress: UpdateGenerationProgressInput) => Promise<void>;
  isGenerationRunActive: (intakeId: string, expectedStartedAt: Date) => Promise<boolean>;
  completeGeneration: (
    learnerId: string,
    intakeId: string,
    draftPath: DraftPath,
    expectedStartedAt?: Date,
  ) => Promise<IntakeRecord | null>;
  failGeneration: (
    learnerId: string,
    intakeId: string,
    errorMessage: string,
    expectedStartedAt?: Date,
  ) => Promise<IntakeRecord | null>;
  countActiveGenerations: (learnerId: string) => Promise<number>;
  recoverStaleGenerations: (input: RecoverStaleGenerationsInput) => Promise<string[]>;
  discard: (learnerId: string, intakeId: string) => Promise<IntakeRecord | null>;
  startPathTransaction: (input: StartPathTransactionInput) => Promise<StartPathTransactionResult>;
}

import type { StepTutorMessageRole } from "@/infra/db/schema";

export interface SavedStudyGuideRecord {
  stepId: string;
  studyGuideMarkdown: string;
  studyGuideGeneratedAt: Date;
}

export interface StepTutorMessageRecord {
  id: string;
  learnerId: string;
  stepId: string;
  role: StepTutorMessageRole;
  content: string;
  orderIndex: number;
  createdAt: Date;
}

export interface AppendTutorMessageInput {
  role: StepTutorMessageRole;
  content: string;
  createdAt?: Date;
}

export interface StepLearningRepository {
  saveStudyGuideForLearner: (
    learnerId: string,
    pathId: string,
    stepId: string,
    studyGuideMarkdown: string,
    generatedAt: Date,
  ) => Promise<SavedStudyGuideRecord | null>;
  listTutorMessages: (learnerId: string, stepId: string) => Promise<StepTutorMessageRecord[]>;
  appendTutorMessages: (
    learnerId: string,
    stepId: string,
    messages: readonly AppendTutorMessageInput[],
  ) => Promise<StepTutorMessageRecord[]>;
  deleteTutorMessages: (learnerId: string, stepId: string) => Promise<number>;
}

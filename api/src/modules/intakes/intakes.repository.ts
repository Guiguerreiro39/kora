import type { DraftPath } from "@/core/ports/ai.port";

export type IntakeStatus = "in_progress" | "completed" | "discarded";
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
  draftPath: DraftPath | null;
  messages: IntakeMessageRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateIntakeInput {
  learnerId: string;
  topic: string;
  initialAssistantMessage: string;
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
  appendMessage: (
    intakeId: string,
    role: IntakeMessageRole,
    content: string,
  ) => Promise<IntakeMessageRecord>;
  saveDraftPath: (
    learnerId: string,
    intakeId: string,
    draftPath: DraftPath,
  ) => Promise<IntakeRecord | null>;
  discard: (learnerId: string, intakeId: string) => Promise<IntakeRecord | null>;
  startPathTransaction: (input: StartPathTransactionInput) => Promise<StartPathTransactionResult>;
}

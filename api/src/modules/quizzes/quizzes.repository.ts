import type { GeneratedQuizQuestion } from "@/core/ports/ai.port";

export interface StepQuizRecord {
  id: string;
  stepId: string;
  learnerId: string;
  version: number;
  questions: GeneratedQuizQuestion[];
  createdAt: Date;
}

export interface QuizAttemptRecord {
  id: string;
  quizId: string;
  stepId: string;
  learnerId: string;
  answers: number[][];
  scorePercent: number;
  passed: boolean;
  createdAt: Date;
}

export interface CreateStepQuizInput {
  learnerId: string;
  stepId: string;
  version: number;
  questions: readonly GeneratedQuizQuestion[];
}

export interface RecordQuizAttemptInput {
  learnerId: string;
  stepId: string;
  quizId: string;
  answers: readonly (readonly number[])[];
  scorePercent: number;
  passed: boolean;
  createdAt: Date;
  recordStickyCompletion: boolean;
}

export interface RecordQuizAttemptOutput {
  attempt: QuizAttemptRecord;
  completionRecorded: boolean;
}

export interface QuizRepository {
  findLatestQuizForStep: (learnerId: string, stepId: string) => Promise<StepQuizRecord | null>;
  findQuizByIdForLearner: (
    learnerId: string,
    stepId: string,
    quizId: string,
  ) => Promise<StepQuizRecord | null>;
  createQuiz: (input: CreateStepQuizInput) => Promise<StepQuizRecord>;
  findLatestAttemptForQuiz: (learnerId: string, quizId: string) => Promise<QuizAttemptRecord | null>;
  countAttemptsForStep: (learnerId: string, stepId: string) => Promise<number>;
  recordAttemptAndOptionalCompletion: (
    input: RecordQuizAttemptInput,
  ) => Promise<RecordQuizAttemptOutput>;
}

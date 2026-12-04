export interface StepNoteRecord {
  stepId: string;
  contentMarkdown: string;
  updatedAt: Date;
}

export type FindStepNoteResult
  = | { exists: true; note: StepNoteRecord | null }
    | { exists: false };

export type UpsertStepNoteResult
  = | { exists: true; note: StepNoteRecord }
    | { exists: false };

export type DeleteStepNoteResult
  = | { exists: true }
    | { exists: false };

export interface PathNoteItemRecord {
  stepId: string;
  stepNumber: number;
  stepOrderIndex: number;
  stepTitle: string;
  contentMarkdown: string;
  updatedAt: Date;
}

export interface PathNotesChapterRecord {
  id: string;
  number: number;
  orderIndex: number;
  title: string;
  notes: PathNoteItemRecord[];
}

export interface PathNotesRecord {
  path: {
    id: string;
    title: string;
  };
  chapters: PathNotesChapterRecord[];
}

export interface NoteRepository {
  findStepNoteForLearner: (learnerId: string, stepId: string) => Promise<FindStepNoteResult>;
  upsertStepNoteForLearner: (
    learnerId: string,
    stepId: string,
    contentMarkdown: string,
    updatedAt: Date,
  ) => Promise<UpsertStepNoteResult>;
  deleteStepNoteForLearner: (learnerId: string, stepId: string) => Promise<DeleteStepNoteResult>;
  findPathNotesForLearner: (learnerId: string, pathId: string) => Promise<PathNotesRecord | null>;
}

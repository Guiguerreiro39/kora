export interface ChapterSummaryRecord {
  chapterId: string;
  summaryMarkdown: string | null;
  summaryGeneratedAt: Date | null;
}

export interface ChapterSummaryStepSource {
  id: string;
  orderIndex: number;
  title: string;
  studyBriefMarkdown: string;
  noteMarkdown: string | null;
}

export interface ChapterSummarySource {
  chapterId: string;
  pathId: string;
  pathTitle: string;
  chapterTitle: string;
  chapterDescription: string;
  summaryMarkdown: string | null;
  summaryGeneratedAt: Date | null;
  steps: ChapterSummaryStepSource[];
}

export interface ChapterSummaryRepository {
  findSummaryForLearner: (learnerId: string, chapterId: string) => Promise<ChapterSummaryRecord | null>;
  findChapterSourceForLearner: (learnerId: string, chapterId: string) => Promise<ChapterSummarySource | null>;
  saveSummaryForLearner: (
    learnerId: string,
    chapterId: string,
    summaryMarkdown: string,
    generatedAt: Date,
  ) => Promise<ChapterSummaryRecord | null>;
}

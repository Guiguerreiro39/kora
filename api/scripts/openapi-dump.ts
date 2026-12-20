import type { AiQuotaRepository } from "../src/core/ports/ai-quota.port";
import type { IntakeRepository } from "../src/modules/intakes/intakes.repository";
import type { NoteRepository } from "../src/modules/notes/notes.repository";
import type { PathRepository } from "../src/modules/paths/paths.repository";
import type { QuizRepository } from "../src/modules/quizzes/quizzes.repository";
import type { StepLearningRepository } from "../src/modules/step-learning/step-learning.repository";
import type { ChapterSummaryRepository } from "../src/modules/summaries/summaries.repository";

import { createApp } from "../src/app";
import { createLogger } from "../src/core/logger";
import { parseEnv } from "../src/env";
import { createFakeAiAdapter } from "../src/infra/ai/fake-ai.adapter";
import { createFakeUrlReachabilityAdapter } from "../src/infra/ai/fake-url-reachability.adapter";
import { MemoryRateLimiterAdapter } from "../src/infra/rate-limit/memory-rate-limiter";

const stubPathRepository: PathRepository = {
  listByLearner: async () => [],
  findByIdForLearner: async () => null,
  findStepForLearner: async () => null,
  create: async () => {
    throw new Error("Not implemented");
  },
  updateStatusForLearner: async () => false,
  deleteForLearner: async () => false,
  listCompletionsByLearner: async () => [],
  upsertCompletion: async () => true,
  removeCompletion: async () => {},
  addResourceForLearner: async () => null,
  deleteResourceForLearner: async () => false,
  listLearnerActivityTimestamps: async () => ({
    noteUpdatedAtByStepId: new Map(),
    quizAttemptCreatedAtByStepId: new Map(),
    latestQuizAttemptByStepId: new Map(),
    tutorMessageCreatedAtByStepId: new Map(),
    failedQuizAttempts: [],
  }),
};

const stubNoteRepository: NoteRepository = {
  findStepNoteForLearner: async () => ({ exists: false }),
  upsertStepNoteForLearner: async () => ({ exists: false }),
  deleteStepNoteForLearner: async () => ({ exists: false }),
  findPathNotesForLearner: async () => null,
};

const stubChapterSummaryRepository: ChapterSummaryRepository = {
  findSummaryForLearner: async () => null,
  findChapterSourceForLearner: async () => null,
  saveSummaryForLearner: async () => null,
};

const stubIntakeRepository: IntakeRepository = {
  create: async () => {
    throw new Error("Not implemented");
  },
  findByIdForLearner: async () => null,
  listByLearner: async () => [],
  updateTopic: async () => {},
  updateBrief: async () => null,
  patchBrief: async () => null,
  appendMessage: async () => {
    throw new Error("Not implemented");
  },
  appendMessages: async () => [],
  appendOpenerMessageIfEmpty: async () => null,
  saveDraftPath: async () => null,
  startGeneration: async () => null,
  updateGenerationAttempt: async () => {},
  updateGenerationProgress: async () => {},
  isGenerationRunActive: async () => false,
  completeGeneration: async () => null,
  failGeneration: async () => null,
  countActiveGenerations: async () => 0,
  recoverStaleGenerations: async () => [],
  discard: async () => null,
  startPathTransaction: async () => {
    throw new Error("Not implemented");
  },
};

const stubQuizRepository: QuizRepository = {
  findLatestQuizForStep: async () => null,
  findQuizByIdForLearner: async () => null,
  createQuiz: async () => {
    throw new Error("Not implemented");
  },
  findLatestAttemptForQuiz: async () => null,
  countAttemptsForStep: async () => 0,
  getQuizStatusSummaryForStep: async () => ({ attemptCount: 0, passed: false, bestScorePercent: null }),
  recordAttemptAndOptionalCompletion: async () => {
    throw new Error("Not implemented");
  },
};

const stubStepLearningRepository: StepLearningRepository = {
  saveStudyGuideForLearner: async () => null,
  listTutorMessages: async () => [],
  appendTutorMessages: async () => [],
  deleteTutorMessages: async () => 0,
};

const stubAiQuotaRepository: AiQuotaRepository = {
  countEventsSince: async () => ({ count: 0, oldestEventAt: null }),
  recordEvent: async () => {},
  tryReserveEvent: async () => "stub-event-id",
  deleteEvent: async () => {},
  listEventsSince: async () => [],
};

const env = parseEnv({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
});

const app = createApp({
  env,
  logger: createLogger(env),
  auth: {
    getSession: async () => null,
    updateProfile: async () => {
      throw new Error("Not implemented");
    },
    handler: async () => new Response("Not implemented", { status: 501 }),
  },
  rateLimiter: new MemoryRateLimiterAdapter(),
  checkDb: async () => {},
  isShuttingDown: () => false,
  pathRepository: stubPathRepository,
  noteRepository: stubNoteRepository,
  chapterSummaryRepository: stubChapterSummaryRepository,
  intakeRepository: stubIntakeRepository,
  quizRepository: stubQuizRepository,
  stepLearningRepository: stubStepLearningRepository,
  aiQuotaRepository: stubAiQuotaRepository,
  ai: createFakeAiAdapter(),
  urlReachability: createFakeUrlReachabilityAdapter(),
});

const response = await app.request("/doc");
if (!response.ok) {
  const body = await response.text();
  throw new Error(`GET /doc failed: ${response.status} ${body}`);
}

const document = await response.json();
process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);

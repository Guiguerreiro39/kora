import type { OpenAPIHono, RouteConfig, RouteHandler } from "@hono/zod-openapi";
import type { Schema } from "hono";
import type { PinoLogger } from "hono-pino";
import type { Logger } from "pino";

import type { IntakeGenerationRegistry } from "@/core/intake-generation-registry";
import type { AiQuotaRepository } from "@/core/ports/ai-quota.port";
import type { AiPort } from "@/core/ports/ai.port";
import type { AuthPort, AuthSession, AuthUser } from "@/core/ports/auth";
import type { RateLimiterPort } from "@/core/ports/rate-limit";
import type { UrlReachabilityPort } from "@/core/ports/url-reachability.port";
import type { Env } from "@/env";
import type { IntakeRepository } from "@/modules/intakes/intakes.repository";
import type { NoteRepository } from "@/modules/notes/notes.repository";
import type { PathRepository } from "@/modules/paths/paths.repository";
import type { QuizRepository } from "@/modules/quizzes/quizzes.repository";
import type { StepLearningRepository } from "@/modules/step-learning/step-learning.repository";
import type { ChapterSummaryRepository } from "@/modules/summaries/summaries.repository";

export interface PlatformDeps {
  env: Env;
  logger: Logger;
  auth: AuthPort;
  rateLimiter: RateLimiterPort;
  pathRepository: PathRepository;
  noteRepository: NoteRepository;
  chapterSummaryRepository: ChapterSummaryRepository;
  intakeRepository: IntakeRepository;
  quizRepository: QuizRepository;
  stepLearningRepository: StepLearningRepository;
  aiQuotaRepository: AiQuotaRepository;
  ai: AiPort;
  urlReachability: UrlReachabilityPort;
  checkDb: () => Promise<void>;
  isShuttingDown?: () => boolean;
  intakeGenerationRegistry?: IntakeGenerationRegistry;
  intakeGenerationOptions?: {
    perCallTimeoutMs?: number;
    perAttemptTimeoutMs?: number;
    overallGenerationTimeoutMs?: number;
    chapterExpansionConcurrency?: number;
    staleGenerationMs?: number;
    now?: () => Date;
  };
}

export interface AppBindings {
  Variables: {
    requestId: string;
    logger: PinoLogger;
    user: AuthUser;
    session: AuthSession;
  };
}

// eslint-disable-next-line ts/no-empty-object-type
export type AppOpenAPI<S extends Schema = {}> = OpenAPIHono<AppBindings, S>;
export type AppRouteHandler<R extends RouteConfig> = RouteHandler<R, AppBindings>;

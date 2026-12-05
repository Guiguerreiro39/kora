import { createRoute } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  QuizAttemptResultSchema,
  QuizStepParamsSchema,
  QuizViewSchema,
  RequestQuizBodySchema,
  SubmitQuizAttemptBodySchema,
} from "./quizzes.schema";

export const getStepQuizRoute = createRoute({
  method: "get",
  path: "/paths/{pathId}/steps/{stepId}/quiz",
  tags: ["Quizzes"],
  security: AUTH_SECURITY,
  request: {
    params: QuizStepParamsSchema,
  },
  responses: {
    200: {
      description: "Latest cached Quiz for an unlocked Step (generated lazily on first request), without correct answers or explanations",
      content: {
        "application/json": {
          schema: QuizViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 429, 503),
  },
});

export const requestStepQuizRoute = createRoute({
  method: "post",
  path: "/paths/{pathId}/steps/{stepId}/quiz",
  tags: ["Quizzes"],
  security: AUTH_SECURITY,
  request: {
    params: QuizStepParamsSchema,
    body: {
      required: false,
      content: {
        "application/json": {
          schema: RequestQuizBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Latest Quiz for the Step, or a fresh question set (version + 1) when `fresh` is true",
      content: {
        "application/json": {
          schema: QuizViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422, 429, 503),
  },
});

export const submitQuizAttemptRoute = createRoute({
  method: "post",
  path: "/paths/{pathId}/steps/{stepId}/quiz/attempts",
  tags: ["Quizzes"],
  security: AUTH_SECURITY,
  request: {
    params: QuizStepParamsSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: SubmitQuizAttemptBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Server-graded Quiz Attempt with per-question feedback and, on a first pass, the sticky Completion and progress delta",
      content: {
        "application/json": {
          schema: QuizAttemptResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422),
  },
});

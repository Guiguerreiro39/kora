import { createRoute } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  CompletionParamsSchema,
  CompletionResultSchema,
  ProgressViewSchema,
  PutCompletionBodySchema,
} from "./progress.schema";

export const getProgressRoute = createRoute({
  method: "get",
  path: "/progress",
  tags: ["Progress"],
  security: AUTH_SECURITY,
  responses: {
    200: {
      description: "Current Learner progress",
      content: {
        "application/json": {
          schema: ProgressViewSchema,
        },
      },
    },
    ...createErrorResponses(401),
  },
});

export const putCompletionRoute = createRoute({
  method: "put",
  path: "/completions/{stepId}",
  tags: ["Progress"],
  security: AUTH_SECURITY,
  request: {
    params: CompletionParamsSchema,
    body: {
      required: false,
      content: {
        "application/json": {
          schema: PutCompletionBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Updated Learner progress after ticking a Step",
      content: {
        "application/json": {
          schema: CompletionResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 422),
  },
});

export const deleteCompletionRoute = createRoute({
  method: "delete",
  path: "/completions/{stepId}",
  tags: ["Progress"],
  security: AUTH_SECURITY,
  request: {
    params: CompletionParamsSchema,
  },
  responses: {
    200: {
      description: "Updated Learner progress after unticking a Step",
      content: {
        "application/json": {
          schema: CompletionResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

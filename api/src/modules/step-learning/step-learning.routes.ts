import { createRoute, z } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  PostStepTutorMessageBodySchema,
  ResetStepTutorResultSchema,
  StepLearningParamsSchema,
  StepTutorThreadViewSchema,
} from "./step-learning.schema";

export const postStudyGuideRoute = createRoute({
  method: "post",
  path: "/paths/{pathId}/steps/{stepId}/study-guide",
  tags: ["Study Guides"],
  security: AUTH_SECURITY,
  request: {
    params: StepLearningParamsSchema,
  },
  responses: {
    200: {
      description: "Server-Sent Events stream of Markdown Study Guide chunks followed by finalized cached metadata",
      content: {
        "text/event-stream": {
          schema: z.string(),
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 429, 503),
  },
});

export const getStepTutorMessagesRoute = createRoute({
  method: "get",
  path: "/paths/{pathId}/steps/{stepId}/tutor/messages",
  tags: ["Step Tutor"],
  security: AUTH_SECURITY,
  request: {
    params: StepLearningParamsSchema,
  },
  responses: {
    200: {
      description: "Persisted Step-scoped Tutor conversation messages for this Learner and Step",
      content: {
        "application/json": {
          schema: StepTutorThreadViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const postStepTutorMessageRoute = createRoute({
  method: "post",
  path: "/paths/{pathId}/steps/{stepId}/tutor/messages",
  tags: ["Step Tutor"],
  security: AUTH_SECURITY,
  request: {
    params: StepLearningParamsSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: PostStepTutorMessageBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Server-Sent Events stream of Step Tutor reply chunks followed by persisted turn metadata",
      content: {
        "text/event-stream": {
          schema: z.string(),
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422, 429, 503),
  },
});

export const deleteStepTutorMessagesRoute = createRoute({
  method: "delete",
  path: "/paths/{pathId}/steps/{stepId}/tutor/messages",
  tags: ["Step Tutor"],
  security: AUTH_SECURITY,
  request: {
    params: StepLearningParamsSchema,
  },
  responses: {
    200: {
      description: "Confirmation that the Step Tutor conversation was reset without altering Study Guides or Notes",
      content: {
        "application/json": {
          schema: ResetStepTutorResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409),
  },
});

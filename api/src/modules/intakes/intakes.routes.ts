import { createRoute, z } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  AiQuotaOverviewSchema,
  CreateIntakeBodySchema,
  GenerateDraftPathBodySchema,
  IntakeIdParamsSchema,
  IntakeListViewSchema,
  IntakeViewSchema,
  ListIntakesQuerySchema,
  PostIntakeMessageBodySchema,
  StartPathResponseSchema,
} from "./intakes.schema";

export const getAiQuotasRoute = createRoute({
  method: "get",
  path: "/ai/quotas",
  tags: ["AI"],
  security: AUTH_SECURITY,
  responses: {
    200: {
      description: "Current Learner's rolling-window AI usage quotas",
      content: {
        "application/json": {
          schema: AiQuotaOverviewSchema,
        },
      },
    },
    ...createErrorResponses(401),
  },
});

export const listIntakesRoute = createRoute({
  method: "get",
  path: "/intakes",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    query: ListIntakesQuerySchema,
  },
  responses: {
    200: {
      description: "Learner's Intakes ordered by most recently updated first",
      content: {
        "application/json": {
          schema: IntakeListViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 422),
  },
});

export const createIntakeRoute = createRoute({
  method: "post",
  path: "/intakes",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: CreateIntakeBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: "Newly created Intake with seeded Intake Brief",
      content: {
        "application/json": {
          schema: IntakeViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 422),
  },
});

export const getIntakeRoute = createRoute({
  method: "get",
  path: "/intakes/{intakeId}",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    params: IntakeIdParamsSchema,
  },
  responses: {
    200: {
      description: "Intake state including conversation messages and latest validated Draft Path",
      content: {
        "application/json": {
          schema: IntakeViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const postIntakeOpenerRoute = createRoute({
  method: "post",
  path: "/intakes/{intakeId}/opener",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    params: IntakeIdParamsSchema,
  },
  responses: {
    200: {
      description: "Server-Sent Events stream of Turn 1 AI opener chunks, Intake Brief updates, and persisted Intake",
      content: {
        "text/event-stream": {
          schema: z.string(),
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 429, 503),
  },
});

export const postIntakeMessageRoute = createRoute({
  method: "post",
  path: "/intakes/{intakeId}/messages",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    params: IntakeIdParamsSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: PostIntakeMessageBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Server-Sent Events stream of assistant reply chunks and optional Draft Path",
      content: {
        "text/event-stream": {
          schema: z.string(),
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422, 429, 503),
  },
});

export const generateDraftPathRoute = createRoute({
  method: "post",
  path: "/intakes/{intakeId}/generate",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    params: IntakeIdParamsSchema,
    body: {
      required: false,
      content: {
        "application/json": {
          schema: GenerateDraftPathBodySchema,
        },
      },
    },
  },
  responses: {
    202: {
      description: "Draft Path generation enqueued in the background",
      content: {
        "application/json": {
          schema: IntakeViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422, 429, 503),
  },
});

export const discardIntakeRoute = createRoute({
  method: "post",
  path: "/intakes/{intakeId}/discard",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    params: IntakeIdParamsSchema,
  },
  responses: {
    200: {
      description: "Discarded Intake",
      content: {
        "application/json": {
          schema: IntakeViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409),
  },
});

export const startPathFromIntakeRoute = createRoute({
  method: "post",
  path: "/intakes/{intakeId}/start",
  tags: ["Intakes"],
  security: AUTH_SECURITY,
  request: {
    params: IntakeIdParamsSchema,
  },
  responses: {
    201: {
      description: "Atomically created active Path linked to the completed Intake",
      content: {
        "application/json": {
          schema: StartPathResponseSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422),
  },
});

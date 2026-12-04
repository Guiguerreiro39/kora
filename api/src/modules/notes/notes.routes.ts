import { createRoute } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  PathNotesParamsSchema,
  PathNotesViewSchema,
  PutStepNoteBodySchema,
  StepNoteParamsSchema,
  StepNoteResponseSchema,
} from "./notes.schema";

export const getStepNoteRoute = createRoute({
  method: "get",
  path: "/steps/{stepId}/note",
  tags: ["Notes"],
  security: AUTH_SECURITY,
  request: {
    params: StepNoteParamsSchema,
  },
  responses: {
    200: {
      description: "Learner's Markdown Note for the Step, or null if none exists",
      content: {
        "application/json": {
          schema: StepNoteResponseSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const putStepNoteRoute = createRoute({
  method: "put",
  path: "/steps/{stepId}/note",
  tags: ["Notes"],
  security: AUTH_SECURITY,
  request: {
    params: StepNoteParamsSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: PutStepNoteBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Saved Markdown Note for the Step, or null when cleared with empty/whitespace content",
      content: {
        "application/json": {
          schema: StepNoteResponseSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 422),
  },
});

export const getPathNotesRoute = createRoute({
  method: "get",
  path: "/paths/{pathId}/notes",
  tags: ["Notes"],
  security: AUTH_SECURITY,
  request: {
    params: PathNotesParamsSchema,
  },
  responses: {
    200: {
      description: "All non-empty Notes the Learner has written across the Path, grouped by Chapter and Step",
      content: {
        "application/json": {
          schema: PathNotesViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

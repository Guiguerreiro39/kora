import { createRoute } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  CompletionParamsSchema,
  CompletionResultSchema,
  CreateResourceBodySchema,
  DeletedResourceSchema,
  DeletePathResultSchema,
  DeleteStepResourceParamsSchema,
  HomeViewSchema,
  ListPathsQuerySchema,
  PatchPathBodySchema,
  PathIdParamsSchema,
  PathListViewSchema,
  PathProgressViewSchema,
  PutCompletionBodySchema,
  ResourceViewSchema,
  StepDetailParamsSchema,
  StepDetailViewSchema,
  StepResourceParamsSchema,
} from "./paths.schema";

export const getHomeRoute = createRoute({
  method: "get",
  path: "/home",
  tags: ["Home"],
  security: AUTH_SECURITY,
  responses: {
    200: {
      description: "Authenticated Learner cross-Path Home summary, Continue studying target, and closest Badge",
      content: {
        "application/json": {
          schema: HomeViewSchema,
        },
      },
    },
    ...createErrorResponses(401),
  },
});

export const listPathsRoute = createRoute({
  method: "get",
  path: "/paths",
  tags: ["Paths"],
  security: AUTH_SECURITY,
  request: {
    query: ListPathsQuerySchema,
  },
  responses: {
    200: {
      description: "Learner's Paths with summary progress, global XP, and global Streak",
      content: {
        "application/json": {
          schema: PathListViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 422),
  },
});

export const getPathRoute = createRoute({
  method: "get",
  path: "/paths/{pathId}",
  tags: ["Paths"],
  security: AUTH_SECURITY,
  request: {
    params: PathIdParamsSchema,
  },
  responses: {
    200: {
      description: "Derived Path progress view including Chapters, Steps, Badges, and global Streak",
      content: {
        "application/json": {
          schema: PathProgressViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const patchPathRoute = createRoute({
  method: "patch",
  path: "/paths/{pathId}",
  tags: ["Paths"],
  security: AUTH_SECURITY,
  request: {
    params: PathIdParamsSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: PatchPathBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Updated Path progress view after archiving or unarchiving",
      content: {
        "application/json": {
          schema: PathProgressViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 422),
  },
});

export const deletePathRoute = createRoute({
  method: "delete",
  path: "/paths/{pathId}",
  tags: ["Paths"],
  security: AUTH_SECURITY,
  request: {
    params: PathIdParamsSchema,
  },
  responses: {
    200: {
      description: "Confirmation of permanent Path deletion with recalculated global XP and Streak",
      content: {
        "application/json": {
          schema: DeletePathResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const getStepRoute = createRoute({
  method: "get",
  path: "/paths/{pathId}/steps/{stepId}",
  tags: ["Steps"],
  security: AUTH_SECURITY,
  request: {
    params: StepDetailParamsSchema,
  },
  responses: {
    200: {
      description: "Dedicated Step workspace detail including Study Brief, Resources, lock state, and navigation links",
      content: {
        "application/json": {
          schema: StepDetailViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const createStepResourceRoute = createRoute({
  method: "post",
  path: "/steps/{stepId}/resources",
  tags: ["Resources"],
  security: AUTH_SECURITY,
  request: {
    params: StepResourceParamsSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: CreateResourceBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: "Created custom external Resource attached to the Step",
      content: {
        "application/json": {
          schema: ResourceViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 422),
  },
});

export const deleteStepResourceRoute = createRoute({
  method: "delete",
  path: "/steps/{stepId}/resources/{resourceId}",
  tags: ["Resources"],
  security: AUTH_SECURITY,
  request: {
    params: DeleteStepResourceParamsSchema,
  },
  responses: {
    200: {
      description: "Deleted custom or generated external Resource from the Step",
      content: {
        "application/json": {
          schema: DeletedResourceSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const putCompletionRoute = createRoute({
  method: "put",
  path: "/completions/{stepId}",
  tags: ["Completions"],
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
      description: "Updated Path progress after recording a Step Completion",
      content: {
        "application/json": {
          schema: CompletionResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409, 422),
  },
});

export const deleteCompletionRoute = createRoute({
  method: "delete",
  path: "/completions/{stepId}",
  tags: ["Completions"],
  security: AUTH_SECURITY,
  request: {
    params: CompletionParamsSchema,
  },
  responses: {
    200: {
      description: "Updated Path progress after removing a Step Completion",
      content: {
        "application/json": {
          schema: CompletionResultSchema,
        },
      },
    },
    ...createErrorResponses(401, 404, 409),
  },
});

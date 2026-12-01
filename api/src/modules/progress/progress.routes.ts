import { createRoute } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import { ProgressViewSchema } from "./progress.schema";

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

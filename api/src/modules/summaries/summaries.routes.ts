import { createRoute, z } from "@hono/zod-openapi";

import { createErrorResponses } from "@/core/errors";
import { AUTH_SECURITY } from "@/core/openapi";
import {
  ChapterSummaryParamsSchema,
  ChapterSummaryViewSchema,
  GenerateChapterSummaryBodySchema,
} from "./summaries.schema";

export const getChapterSummaryRoute = createRoute({
  method: "get",
  path: "/chapters/{chapterId}/summary",
  tags: ["Chapter Summaries"],
  security: AUTH_SECURITY,
  request: {
    params: ChapterSummaryParamsSchema,
  },
  responses: {
    200: {
      description: "Cached Chapter Summary Markdown and generation timestamp, or null fields if not yet generated",
      content: {
        "application/json": {
          schema: ChapterSummaryViewSchema,
        },
      },
    },
    ...createErrorResponses(401, 404),
  },
});

export const postChapterSummaryRoute = createRoute({
  method: "post",
  path: "/chapters/{chapterId}/summary",
  tags: ["Chapter Summaries"],
  security: AUTH_SECURITY,
  request: {
    params: ChapterSummaryParamsSchema,
    body: {
      required: false,
      content: {
        "application/json": {
          schema: GenerateChapterSummaryBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Server-Sent Events stream of Markdown Chapter Summary chunks followed by finalized summary metadata",
      content: {
        "text/event-stream": {
          schema: z.string(),
        },
      },
    },
    ...createErrorResponses(401, 404, 422, 429, 503),
  },
});

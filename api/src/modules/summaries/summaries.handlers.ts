import type {
  getChapterSummaryRoute,
  postChapterSummaryRoute,
} from "./summaries.routes";
import type { createChapterSummaryService } from "./summaries.service";
import type { AppRouteHandler } from "@/core/types";
import { streamSSE } from "hono/streaming";

import { AppError } from "@/core/errors";

export interface SummariesHandlersDeps {
  summaryService: ReturnType<typeof createChapterSummaryService>;
}

export function createSummariesHandlers({ summaryService }: SummariesHandlersDeps) {
  const getChapterSummary: AppRouteHandler<typeof getChapterSummaryRoute> = async (c) => {
    const user = c.get("user");
    const { chapterId } = c.req.valid("param");
    const summary = await summaryService.getChapterSummary(user.id, chapterId);
    return c.json(summary, 200);
  };

  const postChapterSummary: AppRouteHandler<typeof postChapterSummaryRoute> = async (c) => {
    const user = c.get("user");
    const { chapterId } = c.req.valid("param");
    const rawBody = await c.req.text();
    const parsedBody = rawBody.trim().length > 0 ? c.req.valid("json") : {};

    const prepared = await summaryService.prepareSummaryStream(user.id, chapterId, {
      regenerate: parsedBody?.regenerate,
    });

    if (prepared.cached) {
      return streamSSE(c, async (stream) => {
        if (prepared.summary.summaryMarkdown) {
          await stream.writeSSE({
            event: "chunk",
            data: JSON.stringify({ delta: prepared.summary.summaryMarkdown }),
          });
        }
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify({
            summary: prepared.summary,
            cached: true,
          }),
        });
      }) as unknown as ReturnType<typeof c.text>;
    }

    return streamSSE(c, async (stream) => {
      let fullMarkdown = "";
      let producedOutput = false;
      try {
        for await (const delta of prepared.streamChunks(c.req.raw.signal)) {
          if (delta.trim().length > 0) {
            producedOutput = true;
          }
          fullMarkdown += delta;
          await stream.writeSSE({
            event: "chunk",
            data: JSON.stringify({ delta }),
          });
        }

        if (c.req.raw.signal.aborted) {
          if (!producedOutput) {
            await prepared.releaseQuota();
          }
          return;
        }

        const saved = await prepared.finalizeSummary(fullMarkdown);
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify({
            summary: saved,
            cached: false,
          }),
        });
      }
      catch (err) {
        if (!producedOutput) {
          await prepared.releaseQuota();
        }
        const code = err instanceof AppError ? err.code : "STREAM_ERROR";
        const message = err instanceof AppError
          ? err.message
          : "Generating Chapter Summary failed. Please try again.";
        await stream.writeSSE({
          event: "error",
          data: JSON.stringify({
            code,
            message,
            ...(err instanceof AppError && err.details !== undefined ? { details: err.details } : {}),
          }),
        });
      }
    }) as unknown as ReturnType<typeof c.text>;
  };

  return {
    getChapterSummary,
    postChapterSummary,
  };
}

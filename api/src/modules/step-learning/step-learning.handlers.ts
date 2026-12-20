import type {
  deleteStepTutorMessagesRoute,
  getStepTutorMessagesRoute,
  postStepTutorMessageRoute,
  postStudyGuideRoute,
} from "./step-learning.routes";
import type { createStepLearningService } from "./step-learning.service";
import type { AppRouteHandler } from "@/core/types";
import { streamSSE } from "hono/streaming";

import { AppError } from "@/core/errors";

export interface StepLearningHandlersDeps {
  stepLearningService: ReturnType<typeof createStepLearningService>;
}

export function createStepLearningHandlers({ stepLearningService }: StepLearningHandlersDeps) {
  const postStudyGuide: AppRouteHandler<typeof postStudyGuideRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const prepared = await stepLearningService.prepareStudyGuideStream(user.id, pathId, stepId);

    return streamSSE(c, async (stream) => {
      let fullMarkdown = "";
      let producedOutput = false;
      let persisted = false;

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
          if (!producedOutput || fullMarkdown.trim().length === 0) {
            await prepared.releaseQuota();
          }
          return;
        }

        const saved = await prepared.finalizeStudyGuide(fullMarkdown);
        persisted = true;
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify(saved),
        });
      }
      catch (err) {
        if (!persisted && (!producedOutput || fullMarkdown.trim().length === 0)) {
          await prepared.releaseQuota();
        }
        const code = err instanceof AppError ? err.code : "STREAM_ERROR";
        const message = err instanceof AppError
          ? err.message
          : "Generating Study Guide failed. Please try again.";
        await stream.writeSSE({
          event: "error",
          data: JSON.stringify({
            code,
            message,
            ...(err instanceof AppError && err.details !== undefined ? { details: err.details } : {}),
          }),
        });
      }
      finally {
        prepared.releaseLock();
      }
    }) as unknown as ReturnType<typeof c.text>;
  };

  const getStepTutorMessages: AppRouteHandler<typeof getStepTutorMessagesRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const thread = await stepLearningService.listTutorMessages(user.id, pathId, stepId);
    return c.json(thread, 200);
  };

  const postStepTutorMessage: AppRouteHandler<typeof postStepTutorMessageRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const body = c.req.valid("json");
    const prepared = await stepLearningService.prepareTutorStream(
      user.id,
      pathId,
      stepId,
      body.content,
    );

    return streamSSE(c, async (stream) => {
      let fullReply = "";
      let producedOutput = false;
      let persisted = false;

      try {
        for await (const delta of prepared.streamChunks(c.req.raw.signal)) {
          if (delta.trim().length > 0) {
            producedOutput = true;
          }
          fullReply += delta;
          await stream.writeSSE({
            event: "chunk",
            data: JSON.stringify({ delta }),
          });
        }

        if (c.req.raw.signal.aborted) {
          if (!producedOutput || fullReply.trim().length === 0) {
            await prepared.releaseQuota();
          }
          return;
        }

        const finalized = await prepared.finalizeTurn(fullReply);
        persisted = true;
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify(finalized),
        });
      }
      catch (err) {
        if (!persisted && (!producedOutput || fullReply.trim().length === 0)) {
          await prepared.releaseQuota();
        }
        const code = err instanceof AppError ? err.code : "STREAM_ERROR";
        const message = err instanceof AppError
          ? err.message
          : "Streaming Tutor reply failed. Please try again.";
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

  const deleteStepTutorMessages: AppRouteHandler<typeof deleteStepTutorMessagesRoute> = async (c) => {
    const user = c.get("user");
    const { pathId, stepId } = c.req.valid("param");
    const result = await stepLearningService.resetTutorMessages(user.id, pathId, stepId);
    return c.json(result, 200);
  };

  return {
    postStudyGuide,
    getStepTutorMessages,
    postStepTutorMessage,
    deleteStepTutorMessages,
  };
}

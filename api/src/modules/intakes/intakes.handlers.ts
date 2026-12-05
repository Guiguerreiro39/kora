import type {
  createIntakeRoute,
  discardIntakeRoute,
  generateDraftPathRoute,
  getAiQuotasRoute,
  getIntakeRoute,
  listIntakesRoute,
  postIntakeMessageRoute,
  startPathFromIntakeRoute,
} from "./intakes.routes";
import type { createIntakeService } from "./intakes.service";
import type { AiQuotaService } from "@/core/ai-quota";
import type { AppRouteHandler } from "@/core/types";
import { streamSSE } from "hono/streaming";

import { AppError } from "@/core/errors";

export interface IntakesHandlersDeps {
  intakeService: ReturnType<typeof createIntakeService>;
  aiQuota: AiQuotaService;
}

export function createIntakesHandlers({ intakeService, aiQuota }: IntakesHandlersDeps) {
  const getAiQuotas: AppRouteHandler<typeof getAiQuotasRoute> = async (c) => {
    const user = c.get("user");
    const overview = await aiQuota.getOverview(user.id);
    return c.json(overview, 200);
  };

  const listIntakes: AppRouteHandler<typeof listIntakesRoute> = async (c) => {
    const user = c.get("user");
    const { status } = c.req.valid("query");
    const result = await intakeService.listIntakes(user.id, status ?? "in_progress");
    return c.json(result, 200);
  };

  const createIntake: AppRouteHandler<typeof createIntakeRoute> = async (c) => {
    const user = c.get("user");
    const rawBody = await c.req.text();
    const parsedBody = rawBody.trim().length > 0 ? c.req.valid("json") : {};
    const intake = await intakeService.createIntake(user.id, {
      topic: parsedBody?.topic,
      experience: parsedBody?.experience,
      pace: parsedBody?.pace,
      focus: parsedBody?.focus,
    });
    return c.json(intake, 201);
  };

  const getIntake: AppRouteHandler<typeof getIntakeRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const intake = await intakeService.getIntake(user.id, intakeId);
    return c.json(intake, 200);
  };

  const postIntakeMessage: AppRouteHandler<typeof postIntakeMessageRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const { content } = c.req.valid("json");

    const prepared = await intakeService.prepareMessageStream(user.id, intakeId, content);

    return streamSSE(c, async (stream) => {
      let fullReply = "";
      let producedChunk = false;
      try {
        for await (const delta of prepared.streamChunks(c.req.raw.signal)) {
          producedChunk = true;
          fullReply += delta;
          await stream.writeSSE({
            event: "chunk",
            data: JSON.stringify({ delta }),
          });
        }

        let updatedIntake = await prepared.finalizeAssistantMessage(fullReply);
        let verificationSummary: { checked: number; kept: number; dropped: number } | undefined;

        if (prepared.shouldGenerateDraft) {
          try {
            const generated = await prepared.generateOrRefineDraft(c.req.raw.signal);
            updatedIntake = generated.intake;
            verificationSummary = generated.verificationSummary;
            await stream.writeSSE({
              event: "draft",
              data: JSON.stringify({
                draftPath: generated.draftPath,
                verificationSummary,
              }),
            });
          }
          catch (err) {
            const code = err instanceof AppError ? err.code : "DRAFT_GENERATION_FAILED";
            const message = err instanceof AppError
              ? err.message
              : prepared.shouldRefineDraft
                ? "Could not revise Draft Path. Try again or use Regenerate draft."
                : "Could not automatically generate Draft Path. Use Generate now to retry.";
            await stream.writeSSE({
              event: "error",
              data: JSON.stringify({
                code,
                message,
                ...(err instanceof AppError && err.details !== undefined ? { details: err.details } : {}),
              }),
            });
          }
        }

        const latestAssistantMessage = updatedIntake.messages.at(-1) ?? null;
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify({
            message: latestAssistantMessage,
            intake: updatedIntake,
            ...(verificationSummary ? { verificationSummary } : {}),
          }),
        });
      }
      catch (err) {
        if (!producedChunk) {
          await prepared.releaseChatQuota();
        }
        await prepared.releaseUnusedDraftQuota();
        const code = err instanceof AppError ? err.code : "STREAM_ERROR";
        const message = err instanceof AppError
          ? err.message
          : "Streaming reply failed. Please try again.";
        await stream.writeSSE({
          event: "error",
          data: JSON.stringify({ code, message }),
        });
      }
    }) as unknown as ReturnType<typeof c.text>;
  };

  const generateDraftPath: AppRouteHandler<typeof generateDraftPathRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const rawBody = await c.req.text();
    const parsedBody = rawBody.trim().length > 0 ? c.req.valid("json") : {};
    const result = await intakeService.generateDraftPath(
      user.id,
      intakeId,
      parsedBody?.instruction,
      c.req.raw.signal,
    );
    return c.json(result, 200);
  };

  const discardIntake: AppRouteHandler<typeof discardIntakeRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const discarded = await intakeService.discardIntake(user.id, intakeId);
    return c.json(discarded, 200);
  };

  const startPathFromIntake: AppRouteHandler<typeof startPathFromIntakeRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const result = await intakeService.startPath(user.id, intakeId);
    return c.json(result, 201);
  };

  return {
    getAiQuotas,
    listIntakes,
    createIntake,
    getIntake,
    postIntakeMessage,
    generateDraftPath,
    discardIntake,
    startPathFromIntake,
  };
}

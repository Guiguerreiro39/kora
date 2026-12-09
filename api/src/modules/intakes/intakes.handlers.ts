import type {
  createIntakeRoute,
  discardIntakeRoute,
  generateDraftPathRoute,
  getAiQuotasRoute,
  getIntakeRoute,
  listIntakesRoute,
  postIntakeMessageRoute,
  postIntakeOpenerRoute,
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
    const parsedBody = c.req.valid("json");
    const intake = await intakeService.createIntake(user.id, {
      topic: parsedBody.topic,
      experience: parsedBody.experience,
      pace: parsedBody.pace,
      focus: parsedBody.focus,
    });
    return c.json(intake, 201);
  };

  const getIntake: AppRouteHandler<typeof getIntakeRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const intake = await intakeService.getIntake(user.id, intakeId);
    return c.json(intake, 200);
  };

  const postIntakeOpener: AppRouteHandler<typeof postIntakeOpenerRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");

    const prepared = await intakeService.prepareOpenerStream(user.id, intakeId);

    if (prepared.alreadyOpened) {
      return streamSSE(c, async (stream) => {
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify({
            message: prepared.intake.messages[0] ?? null,
            intake: prepared.intake,
          }),
        });
      }) as unknown as ReturnType<typeof c.text>;
    }

    return streamSSE(c, async (stream) => {
      let fullReply = "";
      let persisted = false;
      try {
        for await (const event of prepared.streamEvents(c.req.raw.signal)) {
          if (event.type === "brief") {
            await stream.writeSSE({
              event: "brief",
              data: JSON.stringify({ brief: event.brief }),
            });
          }
          else if (event.delta.length > 0) {
            fullReply += event.delta;
            await stream.writeSSE({
              event: "chunk",
              data: JSON.stringify({ delta: event.delta }),
            });
          }
        }

        const finalized = await prepared.finalizeOpenerMessage(fullReply);
        if (!finalized) {
          await stream.writeSSE({
            event: "error",
            data: JSON.stringify({
              code: "EMPTY_OPENER",
              message: "Could not generate an opening message. Please try again.",
            }),
          });
          return;
        }

        persisted = true;
        await stream.writeSSE({
          event: "done",
          data: JSON.stringify({
            message: finalized.message,
            intake: finalized.intake,
          }),
        });
      }
      catch (err) {
        if (!persisted) {
          await prepared.releaseChatQuota();
        }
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

  const postIntakeMessage: AppRouteHandler<typeof postIntakeMessageRoute> = async (c) => {
    const user = c.get("user");
    const { intakeId } = c.req.valid("param");
    const { content } = c.req.valid("json");

    const prepared = await intakeService.prepareMessageStream(user.id, intakeId, content);

    return streamSSE(c, async (stream) => {
      let fullReply = "";
      let producedChunk = false;
      try {
        for await (const event of prepared.streamEvents(c.req.raw.signal)) {
          if (event.type === "brief") {
            await stream.writeSSE({
              event: "brief",
              data: JSON.stringify({ brief: event.brief }),
            });
          }
          else if (event.delta.length > 0) {
            producedChunk = true;
            fullReply += event.delta;
            await stream.writeSSE({
              event: "chunk",
              data: JSON.stringify({ delta: event.delta }),
            });
          }
        }

        let updatedIntake = await prepared.finalizeAssistantMessage(fullReply);

        if (prepared.shouldGenerateDraft) {
          try {
            updatedIntake = await prepared.enqueueDraftGeneration();
          }
          catch (err) {
            if (err instanceof AppError && err.code === "INTAKE_NOT_ACTIVE") {
              throw err;
            }
            const code = err instanceof AppError ? err.code : "DRAFT_GENERATION_FAILED";
            const message = err instanceof AppError
              ? err.message
              : prepared.shouldRefineDraft
                ? "Could not revise Draft Path. Try again or use Regenerate."
                : "Could not automatically generate Draft Path. Use Generate Draft Path to retry.";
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
    const accepted = await intakeService.generateDraftPath(
      user.id,
      intakeId,
      parsedBody?.instruction,
    );
    return c.json(accepted, 202);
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
    postIntakeOpener,
    postIntakeMessage,
    generateDraftPath,
    discardIntake,
    startPathFromIntake,
  };
}

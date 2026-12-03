import { useQueryClient } from "@tanstack/react-query";
import type { Schema } from "effect";
import { defineContract, useEffectMutation } from "@/shared/api/contracts";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1PathsQueryKey,
  postApiV1Intakes,
  postApiV1IntakesIntakeIdGenerate,
  postApiV1IntakesIntakeIdStart,
} from "@/shared/api/generated/endpoints";
import {
  PostApiV1Intakes201Response,
  PostApiV1IntakesIntakeIdGenerate200Response,
  PostApiV1IntakesIntakeIdStart201Response,
} from "@/shared/api/generated/schemas";
import { resolveApiUrl } from "@/shared/config/env";
import { resetAuthSessionCache } from "@/shared/lib/auth-session-bridge";

export type IntakeData = Schema.Schema.Type<typeof PostApiV1Intakes201Response>;
export type IntakeMessageData = IntakeData["messages"][number];
export type GenerateDraftPathData = Schema.Schema.Type<
  typeof PostApiV1IntakesIntakeIdGenerate200Response
>;
export type DraftPathData = GenerateDraftPathData["draftPath"];
export type UrlVerificationSummaryData = GenerateDraftPathData["verificationSummary"];

export const createIntakeContract = defineContract({
  operation: "PostApiV1Intakes",
  path: "/api/v1/intakes",
  dataSchema: PostApiV1Intakes201Response,
});

export const generateDraftPathContract = defineContract({
  operation: "PostApiV1IntakesIntakeIdGenerate",
  path: "/api/v1/intakes/{intakeId}/generate",
  dataSchema: PostApiV1IntakesIntakeIdGenerate200Response,
});

export const startPathContract = defineContract({
  operation: "PostApiV1IntakesIntakeIdStart",
  path: "/api/v1/intakes/{intakeId}/start",
  dataSchema: PostApiV1IntakesIntakeIdStart201Response,
});

export function useCreateIntake() {
  return useEffectMutation(
    {
      mutationFn: (topic: string) => postApiV1Intakes({ topic }),
    },
    createIntakeContract,
  );
}

export function useGenerateDraftPath() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (input: { intakeId: string; instruction?: string }) =>
        postApiV1IntakesIntakeIdGenerate(
          input.intakeId,
          input.instruction ? { instruction: input.instruction } : {},
        ),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
      },
    },
    generateDraftPathContract,
  );
}

export function useStartPathFromIntake() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (intakeId: string) => postApiV1IntakesIntakeIdStart(intakeId),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() });
      },
    },
    startPathContract,
  );
}

export interface StreamIntakeMessageError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface StreamIntakeMessageCallbacks {
  onChunk: (delta: string) => void;
  onDraft?: (draftPath: DraftPathData, verificationSummary?: UrlVerificationSummaryData) => void;
  onDone?: (payload: {
    message: IntakeMessageData | null;
    intake: IntakeData;
    verificationSummary?: UrlVerificationSummaryData;
  }) => void;
  onStreamError?: (error: { code: string; message: string; details?: unknown }) => void;
  signal?: AbortSignal;
}

function parseSseBlock(block: string): { event: string; data: unknown } | null {
  const lines = block.split("\n");
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      eventName = line.slice("event:".length).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice("data:".length).trim());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const rawData = dataLines.join("\n");
  try {
    return { event: eventName, data: JSON.parse(rawData) };
  } catch {
    return { event: eventName, data: rawData };
  }
}

export async function streamIntakeMessage(
  intakeId: string,
  content: string,
  callbacks: StreamIntakeMessageCallbacks,
): Promise<void> {
  const url = resolveApiUrl(`/api/v1/intakes/${encodeURIComponent(intakeId)}/messages`);
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      "content-type": "application/json",
      accept: "text/event-stream",
    },
    body: JSON.stringify({ content }),
    signal: callbacks.signal,
  });

  if (!response.ok) {
    if (response.status === 401) {
      resetAuthSessionCache();
    }

    let code = "REQUEST_FAILED";
    let message = `Request failed (${response.status})`;
    let details: unknown;

    try {
      const parsed = (await response.json()) as {
        error?: { code?: string; message?: string; details?: unknown };
      };
      if (parsed?.error) {
        code = parsed.error.code ?? code;
        message = parsed.error.message ?? message;
        details = parsed.error.details;
      }
    } catch {
      // Ignore non-JSON error body
    }

    const err: StreamIntakeMessageError = {
      status: response.status,
      code,
      message,
      details,
    };
    throw err;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchBlock = (rawBlock: string) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) {
      return;
    }
    const parsed = parseSseBlock(trimmed);
    if (!parsed) {
      return;
    }

    if (parsed.event === "chunk" && parsed.data && typeof parsed.data === "object") {
      const delta = (parsed.data as { delta?: unknown }).delta;
      if (typeof delta === "string" && delta.length > 0) {
        callbacks.onChunk(delta);
      }
    } else if (parsed.event === "draft" && parsed.data && typeof parsed.data === "object") {
      const payload = parsed.data as {
        draftPath?: DraftPathData;
        verificationSummary?: UrlVerificationSummaryData;
      };
      if (payload.draftPath) {
        callbacks.onDraft?.(payload.draftPath, payload.verificationSummary);
      }
    } else if (parsed.event === "done" && parsed.data && typeof parsed.data === "object") {
      const payload = parsed.data as {
        message?: IntakeMessageData | null;
        intake?: IntakeData;
        verificationSummary?: UrlVerificationSummaryData;
      };
      if (payload.intake) {
        callbacks.onDone?.({
          message: payload.message ?? null,
          intake: payload.intake,
          verificationSummary: payload.verificationSummary,
        });
      }
    } else if (parsed.event === "error" && parsed.data && typeof parsed.data === "object") {
      const payload = parsed.data as { code?: string; message?: string; details?: unknown };
      callbacks.onStreamError?.({
        code: payload.code ?? "STREAM_ERROR",
        message: payload.message ?? "Streaming failed.",
        details: payload.details,
      });
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");
    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      dispatchBlock(block);
      separatorIndex = buffer.indexOf("\n\n");
    }
  }

  buffer += decoder.decode().replaceAll("\r\n", "\n");
  if (buffer.trim().length > 0) {
    dispatchBlock(buffer);
  }
}

import type { QueryClient } from "@tanstack/react-query";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Schema } from "effect";
import { defineContract, useEffectQuery } from "@/shared/api/contracts";
import {
  deleteApiV1PathsPathIdStepsStepIdTutorMessages,
  getApiV1PathsPathIdStepsStepIdTutorMessages,
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdStepsStepIdTutorMessagesQueryKey,
} from "@/shared/api/generated/endpoints";
import type { StepTutorMessageView } from "@/shared/api/generated/models/stepTutorMessageView";
import type { StepTutorThreadView } from "@/shared/api/generated/models/stepTutorThreadView";
import { GetApiV1PathsPathIdStepsStepIdTutorMessages200Response } from "@/shared/api/generated/schemas";
import { consumeSseStream } from "@/shared/api/sse";
import { resolveApiUrl } from "@/shared/config/env";
import { resetAuthSessionCache } from "@/shared/lib/auth-session-bridge";

export type StepTutorThreadData = Schema.Schema.Type<
  typeof GetApiV1PathsPathIdStepsStepIdTutorMessages200Response
>;

export const getStepTutorMessagesContract = defineContract({
  operation: "GetApiV1PathsPathIdStepsStepIdTutorMessages",
  path: "/api/v1/paths/{pathId}/steps/{stepId}/tutor/messages",
  dataSchema: GetApiV1PathsPathIdStepsStepIdTutorMessages200Response,
});

export function useStepTutorMessages(
  pathId: string,
  stepId: string,
  options: { enabled?: boolean } = {},
) {
  return useEffectQuery(
    {
      queryKey: getGetApiV1PathsPathIdStepsStepIdTutorMessagesQueryKey(pathId, stepId),
      queryFn: ({ signal }) =>
        getApiV1PathsPathIdStepsStepIdTutorMessages(pathId, stepId, { signal }),
      enabled: Boolean(pathId) && Boolean(stepId) && (options.enabled ?? true),
    },
    getStepTutorMessagesContract,
  );
}

export function useResetStepTutor(pathId: string, stepId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => deleteApiV1PathsPathIdStepsStepIdTutorMessages(pathId, stepId),
    onSuccess: () => {
      queryClient.setQueryData<StepTutorThreadView>(
        getGetApiV1PathsPathIdStepsStepIdTutorMessagesQueryKey(pathId, stepId),
        {
          stepId,
          messages: [],
        },
      );
      void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
    },
  });
}

export interface StepTutorDonePayload {
  userMessage: StepTutorMessageView;
  assistantMessage: StepTutorMessageView;
  messages: StepTutorMessageView[];
}

export interface StreamStepTutorError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface StreamStepTutorCallbacks {
  onChunk: (delta: string) => void;
  onDone?: (payload: StepTutorDonePayload) => void;
  onStreamError?: (error: { code: string; message: string; details?: unknown }) => void;
  signal?: AbortSignal;
}

export function applyStepTutorTurnToCache(
  queryClient: QueryClient,
  pathId: string,
  stepId: string,
  payload: StepTutorDonePayload,
): void {
  queryClient.setQueryData<StepTutorThreadView>(
    getGetApiV1PathsPathIdStepsStepIdTutorMessagesQueryKey(pathId, stepId),
    {
      stepId,
      messages: payload.messages,
    },
  );
  void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
  void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
}

export async function streamStepTutorMessage(
  pathId: string,
  stepId: string,
  content: string,
  callbacks: StreamStepTutorCallbacks,
): Promise<void> {
  const url = resolveApiUrl(
    `/api/v1/paths/${encodeURIComponent(pathId)}/steps/${encodeURIComponent(stepId)}/tutor/messages`,
  );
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

    const err: StreamStepTutorError = {
      status: response.status,
      code,
      message,
      details,
    };
    throw err;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    if (!callbacks.signal?.aborted) {
      callbacks.onStreamError?.({
        code: "STREAM_INTERRUPTED",
        message: "Tutor reply ended unexpectedly. Please try again.",
      });
    }
    return;
  }

  await consumeSseStream(
    reader,
    (parsed) => {
      if (parsed.event === "chunk" && parsed.data && typeof parsed.data === "object") {
        const delta = (parsed.data as { delta?: unknown }).delta;
        if (typeof delta === "string" && delta.length > 0) {
          callbacks.onChunk(delta);
        }
      } else if (parsed.event === "done" && parsed.data && typeof parsed.data === "object") {
        const payload = parsed.data as Partial<StepTutorDonePayload>;
        if (payload.userMessage && payload.assistantMessage && Array.isArray(payload.messages)) {
          callbacks.onDone?.({
            userMessage: payload.userMessage,
            assistantMessage: payload.assistantMessage,
            messages: payload.messages,
          });
          return true;
        }
      } else if (parsed.event === "error" && parsed.data && typeof parsed.data === "object") {
        const payload = parsed.data as { code?: string; message?: string; details?: unknown };
        callbacks.onStreamError?.({
          code: payload.code ?? "STREAM_ERROR",
          message: payload.message ?? "Tutor reply failed. Please try again.",
          details: payload.details,
        });
        return true;
      }
      return undefined;
    },
    {
      signal: callbacks.signal,
      onUnexpectedEof: () => {
        callbacks.onStreamError?.({
          code: "STREAM_INTERRUPTED",
          message: "Tutor reply ended unexpectedly. Please try again.",
        });
      },
    },
  );
}

import { useQueryClient } from "@tanstack/react-query";
import type { Schema } from "effect";
import { defineContract, useEffectMutation, useEffectQuery } from "@/shared/api/contracts";
import {
  getApiV1Intakes,
  getApiV1IntakesIntakeId,
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1IntakesIntakeIdQueryKey,
  getGetApiV1IntakesQueryKey,
  getGetApiV1PathsQueryKey,
  postApiV1Intakes,
  postApiV1IntakesIntakeIdDiscard,
  postApiV1IntakesIntakeIdGenerate,
  postApiV1IntakesIntakeIdStart,
} from "@/shared/api/generated/endpoints";
import {
  GetApiV1Intakes200Response,
  GetApiV1IntakesIntakeId200Response,
  PostApiV1Intakes201Response,
  PostApiV1IntakesIntakeIdDiscard200Response,
  PostApiV1IntakesIntakeIdGenerate200Response,
  PostApiV1IntakesIntakeIdStart201Response,
} from "@/shared/api/generated/schemas";
import { resolveApiUrl } from "@/shared/config/env";
import { resetAuthSessionCache } from "@/shared/lib/auth-session-bridge";

export type IntakeData = Schema.Schema.Type<typeof PostApiV1Intakes201Response>;
export type IntakeSummaryData = Schema.Schema.Type<
  typeof GetApiV1Intakes200Response
>["intakes"][number];
export type IntakeListData = Schema.Schema.Type<typeof GetApiV1Intakes200Response>;
export type IntakeMessageData = IntakeData["messages"][number];
export type GenerateDraftPathData = Schema.Schema.Type<
  typeof PostApiV1IntakesIntakeIdGenerate200Response
>;
export type DraftPathData = GenerateDraftPathData["draftPath"];
export type UrlVerificationSummaryData = GenerateDraftPathData["verificationSummary"];

export const listIntakesContract = defineContract({
  operation: "GetApiV1Intakes",
  path: "/api/v1/intakes",
  dataSchema: GetApiV1Intakes200Response,
});

export const getIntakeContract = defineContract({
  operation: "GetApiV1IntakesIntakeId",
  path: "/api/v1/intakes/{intakeId}",
  dataSchema: GetApiV1IntakesIntakeId200Response,
});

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

export const discardIntakeContract = defineContract({
  operation: "PostApiV1IntakesIntakeIdDiscard",
  path: "/api/v1/intakes/{intakeId}/discard",
  dataSchema: PostApiV1IntakesIntakeIdDiscard200Response,
});

export const startPathContract = defineContract({
  operation: "PostApiV1IntakesIntakeIdStart",
  path: "/api/v1/intakes/{intakeId}/start",
  dataSchema: PostApiV1IntakesIntakeIdStart201Response,
});

export function useActiveIntakes(options: { enabled?: boolean } = {}) {
  const params = { status: "in_progress" as const };
  return useEffectQuery(
    {
      queryKey: getGetApiV1IntakesQueryKey(params),
      queryFn: ({ signal }) => getApiV1Intakes(params, { signal }),
      enabled: options.enabled ?? true,
    },
    listIntakesContract,
  );
}

export function useIntake(
  intakeId: string | null | undefined,
  options: { enabled?: boolean } = {},
) {
  const resolvedId = intakeId ?? "";
  return useEffectQuery(
    {
      queryKey: getGetApiV1IntakesIntakeIdQueryKey(resolvedId),
      queryFn: ({ signal }) => getApiV1IntakesIntakeId(resolvedId, { signal }),
      enabled: Boolean(intakeId) && (options.enabled ?? true),
    },
    getIntakeContract,
  );
}

export function useCreateIntake() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (topic: string) => postApiV1Intakes({ topic }),
      onSuccess: (created) => {
        queryClient.setQueryData(getGetApiV1IntakesIntakeIdQueryKey(created.id), created);
        void queryClient.invalidateQueries({
          queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
        });
      },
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
      onSuccess: (result) => {
        queryClient.setQueryData(
          getGetApiV1IntakesIntakeIdQueryKey(result.intake.id),
          result.intake,
        );
        void queryClient.invalidateQueries({
          queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
        });
        void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
      },
    },
    generateDraftPathContract,
  );
}

export function useDiscardIntake() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (intakeId: string) => postApiV1IntakesIntakeIdDiscard(intakeId),
      onSuccess: async (discarded) => {
        queryClient.setQueryData(getGetApiV1IntakesIntakeIdQueryKey(discarded.id), discarded);
        await queryClient.invalidateQueries({
          queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
        });
      },
    },
    discardIntakeContract,
  );
}

export function useStartPathFromIntake() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (intakeId: string) => postApiV1IntakesIntakeIdStart(intakeId),
      onSuccess: async (started) => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() }),
          queryClient.invalidateQueries({
            queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
          }),
          queryClient.invalidateQueries({
            queryKey: getGetApiV1IntakesIntakeIdQueryKey(started.intakeId),
          }),
        ]);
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
    } else if (
      (parsed.event === "draft" || parsed.event === "draft_path") &&
      parsed.data &&
      typeof parsed.data === "object"
    ) {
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

import { type QueryClient, type UseQueryOptions, useQueryClient } from "@tanstack/react-query";
import type { Schema } from "effect";
import { defineContract, useEffectMutation, useEffectQuery } from "@/shared/api/contracts";
import {
  getApiV1Intakes,
  getApiV1IntakesIntakeId,
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1HomeQueryKey,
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
  PostApiV1IntakesIntakeIdGenerate202Response,
  PostApiV1IntakesIntakeIdStart201Response,
} from "@/shared/api/generated/schemas";
import { consumeSseStream } from "@/shared/api/sse";
import { resolveApiUrl } from "@/shared/config/env";
import { resetAuthSessionCache } from "@/shared/lib/auth-session-bridge";

export type IntakeData = Schema.Schema.Type<typeof PostApiV1Intakes201Response>;
export type IntakeBriefData = NonNullable<IntakeData["brief"]>;
export type IntakeGenerationProgressData = NonNullable<IntakeData["generationProgress"]>;
export type GenerationChapterStatusData =
  IntakeGenerationProgressData["chapters"][number]["status"];
export type BlueprintRetryReasonData = NonNullable<
  IntakeGenerationProgressData["blueprintRetryReason"]
>;
export type ChapterRepairReasonData = NonNullable<IntakeGenerationProgressData["repairReason"]>;
export type IntakeSummaryData = Schema.Schema.Type<
  typeof GetApiV1Intakes200Response
>["intakes"][number];
export type IntakeListData = Schema.Schema.Type<typeof GetApiV1Intakes200Response>;
export type IntakeMessageData = IntakeData["messages"][number];
export type GenerateDraftPathData = Schema.Schema.Type<
  typeof PostApiV1IntakesIntakeIdGenerate202Response
>;
export type DraftPathData = NonNullable<IntakeData["draftPath"]>;
export interface UrlVerificationSummaryData {
  checked: number;
  kept: number;
  dropped: number;
}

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
  dataSchema: PostApiV1IntakesIntakeIdGenerate202Response,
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

export function useActiveIntakes(
  options: {
    enabled?: boolean;
    refetchInterval?: UseQueryOptions<
      Awaited<ReturnType<typeof getApiV1Intakes>>,
      unknown,
      Awaited<ReturnType<typeof getApiV1Intakes>>,
      ReturnType<typeof getGetApiV1IntakesQueryKey>
    >["refetchInterval"];
    refetchOnMount?: boolean;
  } = {},
) {
  const params = { status: "in_progress" as const };
  return useEffectQuery(
    {
      queryKey: getGetApiV1IntakesQueryKey(params),
      queryFn: ({ signal }) => getApiV1Intakes(params, { signal }),
      enabled: options.enabled ?? true,
      ...(options.refetchInterval !== undefined
        ? { refetchInterval: options.refetchInterval }
        : {}),
      ...(options.refetchOnMount !== undefined ? { refetchOnMount: options.refetchOnMount } : {}),
    },
    listIntakesContract,
  );
}

export function useIntake(
  intakeId: string | null | undefined,
  options: {
    enabled?: boolean;
    refetchInterval?: UseQueryOptions<
      Awaited<ReturnType<typeof getApiV1IntakesIntakeId>>,
      unknown,
      Awaited<ReturnType<typeof getApiV1IntakesIntakeId>>,
      ReturnType<typeof getGetApiV1IntakesIntakeIdQueryKey>
    >["refetchInterval"];
  } = {},
) {
  const resolvedId = intakeId ?? "";
  return useEffectQuery(
    {
      queryKey: getGetApiV1IntakesIntakeIdQueryKey(resolvedId),
      queryFn: ({ signal }) => getApiV1IntakesIntakeId(resolvedId, { signal }),
      enabled: Boolean(intakeId) && (options.enabled ?? true),
      ...(options.refetchInterval !== undefined
        ? { refetchInterval: options.refetchInterval }
        : {}),
    },
    getIntakeContract,
  );
}

export interface CreateIntakeInput {
  topic: string;
  experience?: string | null;
  pace?: string | null;
  focus?: string | null;
}

export function useCreateIntake() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (input: string | CreateIntakeInput) => {
        const payload =
          typeof input === "string"
            ? { topic: input }
            : {
                topic: input.topic,
                ...(input.experience ? { experience: input.experience } : {}),
                ...(input.pace ? { pace: input.pace } : {}),
                ...(input.focus ? { focus: input.focus } : {}),
              };
        return postApiV1Intakes(payload as Parameters<typeof postApiV1Intakes>[0]);
      },
      onSuccess: (created) => {
        queryClient.setQueryData(getGetApiV1IntakesIntakeIdQueryKey(created.id), created);
        void queryClient.invalidateQueries({
          queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
        });
        void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
      },
    },
    createIntakeContract,
  );
}

export function useGenerateDraftPath() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (input: {
        intakeId: string;
        instruction?: string;
        structurePreference?: "linear" | "branching";
      }) => {
        const body: {
          instruction?: string;
          structurePreference?: "linear" | "branching";
        } = {};
        if (input.instruction) {
          body.instruction = input.instruction;
        }
        if (input.structurePreference) {
          body.structurePreference = input.structurePreference;
        }
        return postApiV1IntakesIntakeIdGenerate(input.intakeId, body);
      },
      onSuccess: (updatedIntake) => {
        queryClient.setQueryData(
          getGetApiV1IntakesIntakeIdQueryKey(updatedIntake.id),
          updatedIntake,
        );
        void queryClient.invalidateQueries({
          queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
        });
        void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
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
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
          }),
          queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() }),
        ]);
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
          queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() }),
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
  onBrief?: (brief: IntakeBriefData) => void;
  onDraft?: (draftPath: DraftPathData, verificationSummary?: UrlVerificationSummaryData) => void;
  onDone?: (payload: {
    message: IntakeMessageData | null;
    intake: IntakeData;
    verificationSummary?: UrlVerificationSummaryData;
  }) => void;
  onStreamError?: (error: { code: string; message: string; details?: unknown }) => void;
  queryClient?: QueryClient;
  signal?: AbortSignal;
}

async function postIntakeSse(
  url: string,
  body: Record<string, unknown> | undefined,
  intakeId: string,
  callbacks: StreamIntakeMessageCallbacks,
): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      accept: "text/event-stream",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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
    if (!callbacks.signal?.aborted) {
      callbacks.onStreamError?.({
        code: "STREAM_INTERRUPTED",
        message: "Streaming reply ended unexpectedly. Please try again.",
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
      } else if (parsed.event === "brief" && parsed.data && typeof parsed.data === "object") {
        const brief = (parsed.data as { brief?: IntakeBriefData | null }).brief;
        if (brief) {
          if (callbacks.queryClient) {
            callbacks.queryClient.setQueryData<IntakeData | undefined>(
              getGetApiV1IntakesIntakeIdQueryKey(intakeId),
              (existing) => (existing ? { ...existing, brief } : existing),
            );
          }
          callbacks.onBrief?.(brief);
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
          if (callbacks.queryClient) {
            callbacks.queryClient.setQueryData(
              getGetApiV1IntakesIntakeIdQueryKey(payload.intake.id),
              payload.intake,
            );
            void callbacks.queryClient.invalidateQueries({
              queryKey: getGetApiV1IntakesQueryKey({ status: "in_progress" }),
            });
            void callbacks.queryClient.invalidateQueries({
              queryKey: getGetApiV1HomeQueryKey(),
            });
            if (payload.intake.generationStatus === "generating") {
              void callbacks.queryClient.invalidateQueries({
                queryKey: getGetApiV1IntakesIntakeIdQueryKey(payload.intake.id),
                refetchType: "none",
              });
            }
          }
          callbacks.onDone?.({
            message: payload.message ?? null,
            intake: payload.intake,
            verificationSummary: payload.verificationSummary,
          });
          return true;
        }
      } else if (parsed.event === "error" && parsed.data && typeof parsed.data === "object") {
        const payload = parsed.data as { code?: string; message?: string; details?: unknown };
        callbacks.onStreamError?.({
          code: payload.code ?? "STREAM_ERROR",
          message: payload.message ?? "Streaming failed.",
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
          message: "Streaming reply ended unexpectedly. Please try again.",
        });
      },
    },
  );
}

export async function streamIntakeOpener(
  intakeId: string,
  callbacks: StreamIntakeMessageCallbacks,
): Promise<void> {
  const url = resolveApiUrl(`/api/v1/intakes/${encodeURIComponent(intakeId)}/opener`);
  await postIntakeSse(url, undefined, intakeId, callbacks);
}

export async function streamIntakeMessage(
  intakeId: string,
  content: string,
  callbacks: StreamIntakeMessageCallbacks,
): Promise<void> {
  const url = resolveApiUrl(`/api/v1/intakes/${encodeURIComponent(intakeId)}/messages`);
  await postIntakeSse(url, { content }, intakeId, callbacks);
}

import type { QueryClient } from "@tanstack/react-query";
import {
  getGetApiV1AiQuotasQueryKey,
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdStepsStepIdQueryKey,
} from "@/shared/api/generated/endpoints";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import { consumeSseStream } from "@/shared/api/sse";
import { resolveApiUrl } from "@/shared/config/env";
import { resetAuthSessionCache } from "@/shared/lib/auth-session-bridge";

export interface StudyGuideDonePayload {
  stepId: string;
  studyGuideMarkdown: string;
  studyGuideGeneratedAt: string;
}

export interface StreamStudyGuideError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface StreamStudyGuideCallbacks {
  onChunk: (delta: string) => void;
  onDone?: (payload: StudyGuideDonePayload) => void;
  onStreamError?: (error: { code: string; message: string; details?: unknown }) => void;
  signal?: AbortSignal;
}

export function applyStudyGuideToStepCache(
  queryClient: QueryClient,
  pathId: string,
  stepId: string,
  payload: StudyGuideDonePayload,
): void {
  queryClient.setQueryData<StepDetailView>(
    getGetApiV1PathsPathIdStepsStepIdQueryKey(pathId, stepId),
    (existing) => {
      if (!existing || existing.step.id !== stepId) {
        return existing;
      }
      return {
        ...existing,
        studyGuideMarkdown: payload.studyGuideMarkdown,
        studyGuideGeneratedAt: payload.studyGuideGeneratedAt,
      };
    },
  );
  void queryClient.invalidateQueries({ queryKey: getGetApiV1AiQuotasQueryKey() });
  void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
}

export async function streamStudyGuide(
  pathId: string,
  stepId: string,
  callbacks: StreamStudyGuideCallbacks,
): Promise<void> {
  const url = resolveApiUrl(
    `/api/v1/paths/${encodeURIComponent(pathId)}/steps/${encodeURIComponent(stepId)}/study-guide`,
  );
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      accept: "text/event-stream",
    },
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

    const err: StreamStudyGuideError = {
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
        message: "Study Guide stream ended unexpectedly. Please try again.",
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
        const payload = parsed.data as Partial<StudyGuideDonePayload>;
        if (
          typeof payload.stepId === "string" &&
          typeof payload.studyGuideMarkdown === "string" &&
          typeof payload.studyGuideGeneratedAt === "string"
        ) {
          callbacks.onDone?.({
            stepId: payload.stepId,
            studyGuideMarkdown: payload.studyGuideMarkdown,
            studyGuideGeneratedAt: payload.studyGuideGeneratedAt,
          });
          return true;
        }
      } else if (parsed.event === "error" && parsed.data && typeof parsed.data === "object") {
        const payload = parsed.data as { code?: string; message?: string; details?: unknown };
        callbacks.onStreamError?.({
          code: payload.code ?? "STREAM_ERROR",
          message: payload.message ?? "Generating Study Guide failed. Please try again.",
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
          message: "Study Guide stream ended unexpectedly. Please try again.",
        });
      },
    },
  );
}

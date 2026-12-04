import type { Schema } from "effect";
import { defineContract, useEffectQuery } from "@/shared/api/contracts";
import {
  getApiV1ChaptersChapterIdSummary,
  getGetApiV1ChaptersChapterIdSummaryQueryKey,
} from "@/shared/api/generated/endpoints";
import { GetApiV1ChaptersChapterIdSummary200Response } from "@/shared/api/generated/schemas";
import { resolveApiUrl } from "@/shared/config/env";
import { resetAuthSessionCache } from "@/shared/lib/auth-session-bridge";

export type ChapterSummaryData = Schema.Schema.Type<
  typeof GetApiV1ChaptersChapterIdSummary200Response
>;

export const getChapterSummaryContract = defineContract({
  operation: "GetApiV1ChaptersChapterIdSummary",
  path: "/api/v1/chapters/{chapterId}/summary",
  dataSchema: GetApiV1ChaptersChapterIdSummary200Response,
});

export function useChapterSummary(chapterId: string, options: { enabled?: boolean } = {}) {
  return useEffectQuery(
    {
      queryKey: getGetApiV1ChaptersChapterIdSummaryQueryKey(chapterId),
      queryFn: ({ signal }) => getApiV1ChaptersChapterIdSummary(chapterId, { signal }),
      enabled: Boolean(chapterId) && (options.enabled ?? true),
    },
    getChapterSummaryContract,
  );
}

export interface StreamChapterSummaryError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface StreamChapterSummaryCallbacks {
  regenerate?: boolean;
  onChunk: (delta: string) => void;
  onDone?: (payload: { summary: ChapterSummaryData; cached: boolean }) => void;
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

export async function streamChapterSummary(
  chapterId: string,
  callbacks: StreamChapterSummaryCallbacks,
): Promise<void> {
  const url = resolveApiUrl(`/api/v1/chapters/${encodeURIComponent(chapterId)}/summary`);
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: {
      "content-type": "application/json",
      accept: "text/event-stream",
    },
    body: JSON.stringify({ regenerate: callbacks.regenerate === true }),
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

    const err: StreamChapterSummaryError = {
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
    } else if (parsed.event === "done" && parsed.data && typeof parsed.data === "object") {
      const payload = parsed.data as {
        summary?: ChapterSummaryData;
        cached?: boolean;
      };
      if (payload.summary) {
        callbacks.onDone?.({
          summary: payload.summary,
          cached: payload.cached === true,
        });
      }
    } else if (parsed.event === "error" && parsed.data && typeof parsed.data === "object") {
      const payload = parsed.data as { code?: string; message?: string; details?: unknown };
      callbacks.onStreamError?.({
        code: payload.code ?? "STREAM_ERROR",
        message: payload.message ?? "Generating Chapter Summary failed. Please try again.",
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

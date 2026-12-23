import type {
  AcpProvidersResponse,
  ArchitectSessionState,
  ArchitectSessionsResponse,
  ArchitectStreamEvent,
  BucketStatesResponse,
  CheckCancelledResponse,
  CheckRequest,
  CheckResponse,
  FileConflictResponse,
  FileReadResponse,
  FileWriteRequest,
  FileWriteResponse,
  FlowBriefPatch,
  ModelHealthReport,
  ModelsResponse,
  MutantAuditResult,
  PlayableTrace,
  PlayInitialStatesResponse,
  PlayStepResponse,
  PreviewEvaluateRequest,
  PreviewEvaluateResponse,
  TddKitRequest,
  TddKitResponse,
  TddKitTier,
  TlcCrossCheckResponse,
  TraceEnrichResponse,
  TraceValidationResponse,
  WitnessRequest,
  WitnessResponse,
} from "../../shared/snapshot.ts";

export interface FetchBucketStatesOptions {
  offset?: number;
  limit?: number;
}

export class CheckCancelledClientError extends Error {
  readonly cancelled = true as const;

  constructor(message = "Check superseded by newer edit") {
    super(message);
    this.name = "CheckCancelledClientError";
  }
}

export class FileConflictClientError extends Error {
  readonly status = 409 as const;
  readonly conflict: FileConflictResponse;

  constructor(conflict: FileConflictResponse) {
    super(conflict.error);
    this.name = "FileConflictClientError";
    this.conflict = conflict;
  }
}

export class ApiStatusError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiStatusError";
    this.status = status;
  }
}

export interface StreamAgentEventsOptions {
  after?: number;
  onEvent: (event: ArchitectStreamEvent) => void;
  signal?: AbortSignal;
}

export interface FlowStudioApiClient {
  fetchModels(): Promise<ModelsResponse>;
  runCheck(request: CheckRequest): Promise<CheckResponse>;
  readFile?(filePath: string): Promise<FileReadResponse>;
  saveFile?(request: FileWriteRequest): Promise<FileWriteResponse>;
  fetchBucketStates?(
    modelId: string,
    bucketId: string,
    options?: FetchBucketStatesOptions,
  ): Promise<BucketStatesResponse>;
  fetchPlayInitial?(modelId: string): Promise<PlayInitialStatesResponse>;
  fetchPlayStep?(modelId: string, stateId: string): Promise<PlayStepResponse>;
  findWitness?(modelId: string, request: WitnessRequest): Promise<WitnessResponse>;
  enrichTrace?(modelId: string, trace: PlayableTrace): Promise<TraceEnrichResponse>;
  evaluatePreview?(
    modelId: string,
    request: PreviewEvaluateRequest,
  ): Promise<PreviewEvaluateResponse>;
  fetchModelHealth?(modelId: string): Promise<ModelHealthReport>;
  runVacuityAudit?(modelId: string): Promise<MutantAuditResult>;
  generateTddKit?(modelId: string, request?: TddKitRequest): Promise<TddKitResponse>;
  fetchAgentProviders?(): Promise<AcpProvidersResponse>;
  fetchAgentSessions?(): Promise<ArchitectSessionsResponse>;
  fetchAgentSession?(sessionId: string): Promise<ArchitectSessionState>;
  createAgentSession?(options?: {
    providerId?: string;
    tier?: TddKitTier;
    brief?: FlowBriefPatch;
  }): Promise<ArchitectSessionState>;
  updateAgentBrief?(sessionId: string, patch: FlowBriefPatch): Promise<ArchitectSessionState>;
  sendAgentMessage?(
    sessionId: string,
    request: { text: string; mode?: "chat" | "generate_draft" },
    onEvent: (event: ArchitectStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  streamAgentEvents?(sessionId: string, options: StreamAgentEventsOptions): Promise<void>;
  cancelAgentTurn?(sessionId: string): Promise<void>;
  runTlcCrossCheck?(modelId: string): Promise<TlcCrossCheckResponse>;
  validateRuntimeTrace?(modelId: string, ndjson: string): Promise<TraceValidationResponse>;
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string };
    if (payload.error) {
      return payload.error;
    }
  } catch {
    // Fall back to default status message
  }
  return fallback;
}

async function consumeSseStream(
  response: Response,
  onEvent: (event: ArchitectStreamEvent) => void,
): Promise<void> {
  if (!response.body) {
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("data: ")) {
        onEvent(JSON.parse(trimmed.slice(6)) as ArchitectStreamEvent);
      }
    }
  }
  if (buffer.trim().startsWith("data: ")) {
    onEvent(JSON.parse(buffer.trim().slice(6)) as ArchitectStreamEvent);
  }
}

export function createApiClient(baseUrl = ""): Required<FlowStudioApiClient> {
  return {
    async fetchModels(): Promise<ModelsResponse> {
      const response = await fetch(`${baseUrl}/api/models`);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Failed to load models (${response.status}): ${text}`);
      }
      return (await response.json()) as ModelsResponse;
    },

    async runCheck(request: CheckRequest): Promise<CheckResponse> {
      const response = await fetch(`${baseUrl}/api/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        let message = `Model check failed (${response.status})`;
        try {
          const payload = (await response.json()) as Partial<CheckCancelledResponse> & {
            error?: string;
          };
          if (response.status === 409 && payload.cancelled === true) {
            throw new CheckCancelledClientError(payload.error);
          }
          if (payload.error) {
            message = payload.error;
          }
        } catch (err) {
          if (err instanceof CheckCancelledClientError) {
            throw err;
          }
        }
        throw new Error(message);
      }
      return (await response.json()) as CheckResponse;
    },

    async readFile(filePath: string): Promise<FileReadResponse> {
      const response = await fetch(`${baseUrl}/api/files?path=${encodeURIComponent(filePath)}`);
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to read file (${response.status})`),
        );
      }
      return (await response.json()) as FileReadResponse;
    },

    async saveFile(request: FileWriteRequest): Promise<FileWriteResponse> {
      const response = await fetch(`${baseUrl}/api/files`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (response.status === 409) {
        const payload = (await response.json()) as FileConflictResponse;
        throw new FileConflictClientError(payload);
      }
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to save file (${response.status})`),
        );
      }
      return (await response.json()) as FileWriteResponse;
    },

    async fetchBucketStates(
      modelId: string,
      bucketId: string,
      options: FetchBucketStatesOptions = {},
    ): Promise<BucketStatesResponse> {
      const params = new URLSearchParams();
      if (options.offset !== undefined) {
        params.set("offset", String(options.offset));
      }
      if (options.limit !== undefined) {
        params.set("limit", String(options.limit));
      }
      const query = params.toString();
      const url = `${baseUrl}/api/models/${encodeURIComponent(modelId)}/buckets/${encodeURIComponent(bucketId)}/states${query ? `?${query}` : ""}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to load concrete states (${response.status})`),
        );
      }
      return (await response.json()) as BucketStatesResponse;
    },

    async fetchPlayInitial(modelId: string): Promise<PlayInitialStatesResponse> {
      const response = await fetch(
        `${baseUrl}/api/models/${encodeURIComponent(modelId)}/play/initial`,
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to load initial states (${response.status})`),
        );
      }
      return (await response.json()) as PlayInitialStatesResponse;
    },

    async fetchPlayStep(modelId: string, stateId: string): Promise<PlayStepResponse> {
      const response = await fetch(
        `${baseUrl}/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(stateId)}`,
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to load step transitions (${response.status})`),
        );
      }
      return (await response.json()) as PlayStepResponse;
    },

    async findWitness(modelId: string, request: WitnessRequest): Promise<WitnessResponse> {
      const response = await fetch(`${baseUrl}/api/models/${encodeURIComponent(modelId)}/witness`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to find witness trace (${response.status})`),
        );
      }
      return (await response.json()) as WitnessResponse;
    },

    async enrichTrace(modelId: string, trace: PlayableTrace): Promise<TraceEnrichResponse> {
      const response = await fetch(
        `${baseUrl}/api/models/${encodeURIComponent(modelId)}/trace/enrich`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ trace }),
        },
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to enrich trace (${response.status})`),
        );
      }
      return (await response.json()) as TraceEnrichResponse;
    },

    async evaluatePreview(
      modelId: string,
      request: PreviewEvaluateRequest,
    ): Promise<PreviewEvaluateResponse> {
      const response = await fetch(`${baseUrl}/api/models/${encodeURIComponent(modelId)}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to evaluate preview (${response.status})`),
        );
      }
      return (await response.json()) as PreviewEvaluateResponse;
    },

    async fetchModelHealth(modelId: string): Promise<ModelHealthReport> {
      const response = await fetch(`${baseUrl}/api/models/${encodeURIComponent(modelId)}/health`);
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to load model health (${response.status})`),
        );
      }
      return (await response.json()) as ModelHealthReport;
    },

    async runVacuityAudit(modelId: string): Promise<MutantAuditResult> {
      const response = await fetch(
        `${baseUrl}/api/models/${encodeURIComponent(modelId)}/audit-vacuity`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to run vacuity audit (${response.status})`),
        );
      }
      return (await response.json()) as MutantAuditResult;
    },

    async generateTddKit(modelId: string, request: TddKitRequest = {}): Promise<TddKitResponse> {
      const response = await fetch(`${baseUrl}/api/models/${encodeURIComponent(modelId)}/tdd-kit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to generate TDD kit (${response.status})`),
        );
      }
      return (await response.json()) as TddKitResponse;
    },

    async fetchAgentProviders(): Promise<AcpProvidersResponse> {
      const response = await fetch(`${baseUrl}/api/agent/providers`);
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Failed to load ACP providers (${response.status})`),
        );
      }
      return (await response.json()) as AcpProvidersResponse;
    },

    async fetchAgentSessions(): Promise<ArchitectSessionsResponse> {
      const response = await fetch(`${baseUrl}/api/agent/sessions`);
      if (!response.ok) {
        throw new ApiStatusError(
          response.status,
          await readErrorMessage(
            response,
            `Failed to list Architect sessions (${response.status})`,
          ),
        );
      }
      return (await response.json()) as ArchitectSessionsResponse;
    },

    async fetchAgentSession(sessionId: string): Promise<ArchitectSessionState> {
      const response = await fetch(
        `${baseUrl}/api/agent/sessions/${encodeURIComponent(sessionId)}`,
      );
      if (!response.ok) {
        throw new ApiStatusError(
          response.status,
          await readErrorMessage(response, `Failed to load Architect session (${response.status})`),
        );
      }
      return (await response.json()) as ArchitectSessionState;
    },

    async createAgentSession(options?: {
      providerId?: string;
      tier?: TddKitTier;
      brief?: FlowBriefPatch;
    }): Promise<ArchitectSessionState> {
      const response = await fetch(`${baseUrl}/api/agent/sessions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(options ?? {}),
      });
      if (!response.ok) {
        throw new ApiStatusError(
          response.status,
          await readErrorMessage(
            response,
            `Failed to start Architect session (${response.status})`,
          ),
        );
      }
      return (await response.json()) as ArchitectSessionState;
    },

    async updateAgentBrief(
      sessionId: string,
      patch: FlowBriefPatch,
    ): Promise<ArchitectSessionState> {
      const response = await fetch(
        `${baseUrl}/api/agent/sessions/${encodeURIComponent(sessionId)}/brief`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
      );
      if (!response.ok) {
        throw new ApiStatusError(
          response.status,
          await readErrorMessage(response, `Failed to update Flow Brief (${response.status})`),
        );
      }
      return (await response.json()) as ArchitectSessionState;
    },

    async sendAgentMessage(
      sessionId: string,
      request: { text: string; mode?: "chat" | "generate_draft" },
      onEvent: (event: ArchitectStreamEvent) => void,
      signal?: AbortSignal,
    ): Promise<void> {
      const response = await fetch(
        `${baseUrl}/api/agent/sessions/${encodeURIComponent(sessionId)}/message`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
          signal,
        },
      );
      if (!response.ok) {
        throw new ApiStatusError(
          response.status,
          await readErrorMessage(response, `Architect message failed (${response.status})`),
        );
      }
      await consumeSseStream(response, onEvent);
    },

    async streamAgentEvents(sessionId: string, options: StreamAgentEventsOptions): Promise<void> {
      const query =
        typeof options.after === "number" && Number.isInteger(options.after) && options.after >= 0
          ? `?after=${encodeURIComponent(String(options.after))}`
          : "";
      const response = await fetch(
        `${baseUrl}/api/agent/sessions/${encodeURIComponent(sessionId)}/events${query}`,
        {
          method: "GET",
          signal: options.signal,
        },
      );
      if (!response.ok) {
        throw new ApiStatusError(
          response.status,
          await readErrorMessage(
            response,
            `Failed to attach to Architect session (${response.status})`,
          ),
        );
      }
      await consumeSseStream(response, options.onEvent);
    },

    async cancelAgentTurn(sessionId: string): Promise<void> {
      await fetch(`${baseUrl}/api/agent/sessions/${encodeURIComponent(sessionId)}/cancel`, {
        method: "POST",
      });
    },

    async runTlcCrossCheck(modelId: string): Promise<TlcCrossCheckResponse> {
      const response = await fetch(
        `${baseUrl}/api/models/${encodeURIComponent(modelId)}/tlc-crosscheck`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Java TLC cross-check failed (${response.status})`),
        );
      }
      return (await response.json()) as TlcCrossCheckResponse;
    },

    async validateRuntimeTrace(modelId: string, ndjson: string): Promise<TraceValidationResponse> {
      const response = await fetch(
        `${baseUrl}/api/models/${encodeURIComponent(modelId)}/trace-validate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ndjson }),
        },
      );
      if (!response.ok) {
        throw new Error(
          await readErrorMessage(response, `Runtime trace validation failed (${response.status})`),
        );
      }
      return (await response.json()) as TraceValidationResponse;
    },
  };
}

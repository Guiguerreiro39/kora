import type {
  BucketStatesResponse,
  CheckRequest,
  CheckResponse,
  ModelsResponse,
} from "../../shared/snapshot.ts";

export interface FetchBucketStatesOptions {
  offset?: number;
  limit?: number;
}

export interface FlowStudioApiClient {
  fetchModels(): Promise<ModelsResponse>;
  runCheck(request: CheckRequest): Promise<CheckResponse>;
  fetchBucketStates?(
    modelId: string,
    bucketId: string,
    options?: FetchBucketStatesOptions,
  ): Promise<BucketStatesResponse>;
}

export function createApiClient(baseUrl = ""): FlowStudioApiClient {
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
          const payload = (await response.json()) as { error?: string };
          if (payload.error) {
            message = payload.error;
          }
        } catch {
          // Use fallback status message
        }
        throw new Error(message);
      }
      return (await response.json()) as CheckResponse;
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
        let message = `Failed to load concrete states (${response.status})`;
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload.error) {
            message = payload.error;
          }
        } catch {
          // Use fallback status message
        }
        throw new Error(message);
      }
      return (await response.json()) as BucketStatesResponse;
    },
  };
}

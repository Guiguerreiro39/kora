import type {
  BucketStatesResponse,
  ConcreteStateItem,
  FlowModelSnapshot,
  ModelSourceKind,
  TlcCrossCheckResponse,
} from "../shared/snapshot.ts";
import type { ConcreteGraphIndex } from "./concrete-graph.ts";

export interface StoredJobContext {
  sourceKind: ModelSourceKind;
  entryPath: string;
  entrySource: string;
  configSource?: string;
  extraFiles: Record<string, string>;
  viewPath?: string;
  viewSource?: string | null;
  compiledTla?: string;
}

export interface StoredModelCheck {
  modelId: string;
  snapshot: FlowModelSnapshot;
  bucketStates: Map<string, ConcreteStateItem[]>;
  graphIndex?: ConcreteGraphIndex;
  jobContext?: StoredJobContext;
  lastTlcCrossCheck?: TlcCrossCheckResponse;
  storedAt: number;
}

const DEFAULT_MAX_ENTRIES = 20;
const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 200;

export class StateStore {
  private readonly maxEntries: number;
  private readonly entries = new Map<string, StoredModelCheck>();

  constructor(maxEntries = DEFAULT_MAX_ENTRIES) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  set(entry: Omit<StoredModelCheck, "storedAt">): void {
    if (this.entries.has(entry.modelId)) {
      this.entries.delete(entry.modelId);
    }
    this.entries.set(entry.modelId, {
      ...entry,
      storedAt: Date.now(),
    });
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.entries.delete(oldestKey);
    }
  }

  get(modelId: string): StoredModelCheck | undefined {
    const existing = this.entries.get(modelId);
    if (!existing) {
      return undefined;
    }
    // Refresh recency for LRU eviction
    this.entries.delete(modelId);
    this.entries.set(modelId, existing);
    return existing;
  }

  getBucketStates(
    modelId: string,
    bucketId: string,
    opts: { offset?: number; limit?: number } = {},
  ): BucketStatesResponse | null {
    const entry = this.get(modelId);
    if (!entry) {
      return null;
    }
    const allStates = entry.bucketStates.get(bucketId);
    if (!allStates) {
      return null;
    }

    const rawOffset =
      typeof opts.offset === "number" && Number.isFinite(opts.offset) ? opts.offset : 0;
    const rawLimit =
      typeof opts.limit === "number" && Number.isFinite(opts.limit)
        ? opts.limit
        : DEFAULT_PAGE_LIMIT;

    const offset = Math.max(0, Math.floor(rawOffset));
    const limit = Math.max(1, Math.min(MAX_PAGE_LIMIT, Math.floor(rawLimit)));
    const states = allStates.slice(offset, offset + limit);

    return {
      modelId,
      bucketId,
      total: allStates.length,
      offset,
      limit,
      states,
    };
  }

  clear(): void {
    this.entries.clear();
  }
}

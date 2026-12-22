import { Worker } from "node:worker_threads";
import type {
  CheckDiagnostic,
  CheckLimits,
  CheckResponse,
  ConcreteStateItem,
  ModelSourceKind,
  ProjectionRequest,
} from "../shared/snapshot.ts";
import { projectToSnapshotWithIndex, type RawWorkerCheckOutput } from "./projector.ts";

export interface WorkerCheckIndexedResult {
  response: CheckResponse;
  raw: RawWorkerCheckOutput | null;
  bucketStates: Map<string, ConcreteStateItem[]>;
}

export interface WorkerCheckJob {
  modelId: string;
  title: string;
  sourceKind: ModelSourceKind;
  entryPath: string;
  entrySource: string;
  configSource?: string;
  extraFiles: Record<string, string>;
  viewPath?: string;
  viewSource?: string | null;
  projection?: ProjectionRequest;
  limits?: CheckLimits;
}

export interface RunCheckOptions {
  cancelPrevious?: boolean;
}

export class CheckCancelledError extends Error {
  readonly cancelled = true as const;

  constructor(message = "Check superseded by newer edit") {
    super(message);
    this.name = "CheckCancelledError";
  }
}

interface WorkerSuccessMessage {
  id: number;
  ok: true;
  output: {
    raw: RawWorkerCheckOutput;
    diagnostics: CheckDiagnostic[];
  };
}

interface WorkerFailureMessage {
  id: number;
  ok: false;
  error: string;
  diagnostics: CheckDiagnostic[];
}

type WorkerResponseMessage = WorkerSuccessMessage | WorkerFailureMessage;

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_STATES = 10_000;

export class WorkerHost {
  private worker: Worker | null = null;
  private nextId = 1;
  private generation = 0;
  private activeCancel: (() => void) | null = null;
  private tail: Promise<void> = Promise.resolve();
  private disposed = false;

  private ensureWorker(): Worker {
    if (this.disposed) {
      throw new Error("WorkerHost has been disposed");
    }
    if (!this.worker) {
      const workerUrl = new URL("./check-worker.mjs", import.meta.url);
      this.worker = new Worker(workerUrl);
      this.worker.unref();
    }
    return this.worker;
  }

  private async killWorker(): Promise<void> {
    const active = this.worker;
    this.worker = null;
    if (active) {
      try {
        await active.terminate();
      } catch {
        // Ignore terminate race on already-exited workers
      }
    }
  }

  async runCheck(job: WorkerCheckJob, options: RunCheckOptions = {}): Promise<CheckResponse> {
    const result = await this.runCheckWithIndex(job, options);
    return result.response;
  }

  async runCheckWithIndex(
    job: WorkerCheckJob,
    options: RunCheckOptions = {},
  ): Promise<WorkerCheckIndexedResult> {
    const cancelPrevious = options.cancelPrevious ?? true;
    if (cancelPrevious) {
      this.generation += 1;
      this.activeCancel?.();
    }
    const myGeneration = this.generation;

    let releaseQueue: () => void = () => {};
    const prev = this.tail;
    this.tail = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });

    await prev;
    try {
      if (this.disposed) {
        throw new Error("WorkerHost has been disposed");
      }
      if (cancelPrevious && myGeneration < this.generation) {
        throw new CheckCancelledError();
      }
      return await this.executeSingle(job);
    } finally {
      releaseQueue();
    }
  }

  private async executeSingle(job: WorkerCheckJob): Promise<WorkerCheckIndexedResult> {
    const worker = this.ensureWorker();
    const requestId = this.nextId;
    this.nextId += 1;

    const timeoutMs = Math.max(20, Number(job.limits?.timeoutMs ?? DEFAULT_TIMEOUT_MS));
    const maxStates = Math.max(1, Number(job.limits?.maxStates ?? DEFAULT_MAX_STATES));
    const startedAt = performance.now();

    return new Promise<WorkerCheckIndexedResult>((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        if (this.activeCancel === cancelActive) {
          this.activeCancel = null;
        }
        worker.off("message", onMessage);
        worker.off("error", onError);
        worker.off("exit", onExit);
      };

      const cancelActive = () => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        void this.killWorker().finally(() => {
          reject(new CheckCancelledError());
        });
      };

      this.activeCancel = cancelActive;

      const onMessage = (msg: WorkerResponseMessage) => {
        if (msg.id !== requestId || settled) {
          return;
        }
        settled = true;
        cleanup();

        if (!msg.ok) {
          resolve({
            response: {
              snapshot: {
                schemaVersion: 1,
                modelId: job.modelId,
                title: job.title,
                engine: "tla-ts",
                sourceKind: job.sourceKind,
                stats: {
                  distinctStates: 0,
                  totalTransitions: 0,
                  initialStates: 0,
                  maxDepth: 0,
                  durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
                  truncated: false,
                },
                projection: {
                  mode: "raw",
                  availableVariables: [],
                  activeVariables: [],
                },
                invariants: [],
                groups: [],
                quotientNodes: [],
                quotientEdges: [],
              },
              diagnostics:
                msg.diagnostics.length > 0
                  ? msg.diagnostics
                  : [{ severity: "error", message: msg.error, file: job.entryPath }],
            },
            raw: null,
            bucketStates: new Map(),
          });
          return;
        }

        const { snapshot, bucketStates } = projectToSnapshotWithIndex(msg.output.raw, {
          requestedMode: job.projection?.mode,
          requestedVariables: job.projection?.variables,
        });

        resolve({
          response: {
            snapshot,
            ...(msg.output.raw.compiledTla !== undefined
              ? { compiledTla: msg.output.raw.compiledTla }
              : {}),
            diagnostics: msg.output.diagnostics,
          },
          raw: msg.output.raw,
          bucketStates,
        });
      };

      const onError = (err: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        void this.killWorker().finally(() => {
          reject(err);
        });
      };

      const onExit = (code: number) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        this.worker = null;
        reject(new Error(`Check worker exited unexpectedly with code ${code}`));
      };

      const timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        const timeoutResult: WorkerCheckIndexedResult = {
          response: {
            snapshot: {
              schemaVersion: 1,
              modelId: job.modelId,
              title: job.title,
              engine: "tla-ts",
              sourceKind: job.sourceKind,
              stats: {
                distinctStates: 0,
                totalTransitions: 0,
                initialStates: 0,
                maxDepth: 0,
                durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
                truncated: true,
                capReason: "timeout",
              },
              projection: {
                mode: "raw",
                availableVariables: [],
                activeVariables: [],
              },
              invariants: [],
              groups: [],
              quotientNodes: [],
              quotientEdges: [],
            },
            diagnostics: [
              {
                severity: "error",
                message: `Model check timed out after ${timeoutMs}ms and was terminated.`,
                file: job.entryPath,
              },
            ],
          },
          raw: null,
          bucketStates: new Map(),
        };
        void this.killWorker().finally(() => {
          resolve(timeoutResult);
        });
      }, timeoutMs);

      worker.on("message", onMessage);
      worker.on("error", onError);
      worker.on("exit", onExit);

      worker.postMessage({
        id: requestId,
        payload: {
          modelId: job.modelId,
          title: job.title,
          sourceKind: job.sourceKind,
          entryPath: job.entryPath,
          entrySource: job.entrySource,
          configSource: job.configSource,
          extraFiles: job.extraFiles,
          viewPath: job.viewPath,
          viewSource: job.viewSource,
          limits: { maxStates, timeoutMs },
        },
      });
    });
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.activeCancel?.();
    await this.killWorker();
  }
}

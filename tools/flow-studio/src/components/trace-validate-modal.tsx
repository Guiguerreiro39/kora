import { useEffect, useRef, useState } from "react";
import type { PlayableTrace, TraceValidationResponse } from "../../shared/snapshot.ts";
import type { FlowStudioApiClient } from "../lib/api-client.ts";

export interface TraceValidateModalProps {
  open: boolean;
  modelId: string;
  apiClient: FlowStudioApiClient;
  onClose: () => void;
  onOpenTrace: (trace: PlayableTrace, initialStepIndex: number) => void;
}

export function TraceValidateModal({
  open,
  modelId,
  apiClient,
  onClose,
  onOpenTrace,
}: TraceValidateModalProps) {
  const [ndjson, setNdjson] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TraceValidationResponse | null>(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  const prevModelIdRef = useRef(modelId);
  useEffect(() => {
    if (prevModelIdRef.current !== modelId) {
      prevModelIdRef.current = modelId;
      requestSeqRef.current += 1;
      setNdjson("");
      setError(null);
      setResult(null);
      setLoading(false);
    }
  }, [modelId]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    const text = await file.text();
    if (!mountedRef.current || requestSeqRef.current !== seq) {
      return;
    }
    setNdjson(text);
    setError(null);
    setResult(null);
  };

  const handleValidate = async () => {
    if (!apiClient.validateRuntimeTrace) {
      setError("Trace validation endpoint is not configured.");
      return;
    }
    if (!ndjson.trim()) {
      setError("Paste or load an NDJSON runtime trace first.");
      return;
    }
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await apiClient.validateRuntimeTrace(modelId, ndjson);
      if (!mountedRef.current || requestSeqRef.current !== seq) {
        return;
      }
      setResult(response);
      if (response.trace) {
        onOpenTrace(response.trace, response.divergingStepIndex ?? 0);
      }
    } catch (err) {
      if (!mountedRef.current || requestSeqRef.current !== seq) {
        return;
      }
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current && requestSeqRef.current === seq) {
        setLoading(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Validate NDJSON runtime trace"
      data-slot="trace-validate-modal"
      className="bg-ink/35 fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="border-rule-strong bg-paper flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-md border">
        <div className="border-rule bg-paper-2 flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-ink text-sm font-semibold">Validate NDJSON Runtime Trace</h2>
            <p className="text-pencil font-mono text-xs">{modelId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border-rule text-graphite hover:text-ink rounded-md border px-2 py-1 text-xs"
          >
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-graphite">
              Paste one JSON event per line (or load a `.ndjson` / `.jsonl` file).
            </span>
            <label className="border-rule-strong bg-paper-2 text-ink hover:border-ink cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium">
              Load file
              <input
                type="file"
                accept=".ndjson,.jsonl,.txt"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            aria-label="NDJSON trace input"
            rows={8}
            placeholder={
              '{"action":"Init","vars":{"count":0}}\n{"action":"Inc","vars":{"count":1}}'
            }
            value={ndjson}
            onChange={(e) => setNdjson(e.target.value)}
            className="border-rule-strong bg-paper text-ink w-full rounded-md border p-2.5 font-mono text-xs"
          />

          {error ? (
            <div
              role="alert"
              className="border-alarm bg-alarm-wash text-alarm rounded-md border p-2.5"
            >
              {error}
            </div>
          ) : null}

          {result ? (
            <div
              data-slot="trace-validate-result"
              data-status={result.status}
              className={`rounded-md border p-2.5 ${
                result.status === "valid"
                  ? "border-accent-border bg-accent-wash text-accent"
                  : result.status === "diverged" || result.status === "error"
                    ? "border-alarm bg-alarm-wash text-alarm"
                    : "border-rule bg-paper-2 text-graphite"
              }`}
            >
              <div className="font-mono font-semibold">Trace validation: {result.status}</div>
              <div className="mt-1 font-mono tabular-nums">
                Matched {result.matchedSteps}/{result.totalSteps} step(s)
                {result.divergingStepIndex !== undefined
                  ? `, diverged at step ${result.divergingStepIndex}`
                  : ""}
              </div>
              {result.diagnostic ? <p className="mt-1">{result.diagnostic}</p> : null}
              {result.reason ? <p className="mt-1">{result.reason}</p> : null}
            </div>
          ) : null}
        </div>

        <div className="border-rule bg-paper-2 flex items-center justify-end gap-2 border-t px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="border-rule-strong bg-paper text-graphite hover:text-ink rounded-md border px-3 py-1.5 text-xs font-medium"
          >
            Close
          </button>
          <button
            type="button"
            disabled={loading || !ndjson.trim()}
            onClick={() => void handleValidate()}
            data-slot="trace-validate-submit"
            className="bg-accent text-on-accent hover:bg-accent-hover rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-45"
          >
            {loading ? "Validating…" : "Validate Trace"}
          </button>
        </div>
      </div>
    </div>
  );
}

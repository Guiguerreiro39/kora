import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import {
  buildFallbackPreview,
  evaluateStatePreview,
  MAX_PREVIEW_BYTES,
  validatePreviewDescriptor,
} from "../../server/preview-evaluator.ts";
import type {
  PlayInitialStatesResponse,
  PlayStepResponse,
  PreviewEvaluateResponse,
} from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const tempDirs: string[] = [];
const hostsToDispose: Array<{ dispose(): Promise<void> }> = [];

afterEach(async () => {
  for (const host of hostsToDispose.splice(0)) {
    await host.dispose();
  }
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("Flow Studio VisB-lite Domain UI Preview Cards (#203)", () => {
  it("evaluates real IntakeGeneration.tla preview(vars) via GET /play/step and POST /preview", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    const initState = initBody.initialStates[0];
    expect(initState).toBeDefined();

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initState?.stateId ?? "")}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;
    expect(stepBody.preview).toBeDefined();
    expect(stepBody.preview?.summary).toBe("Intake idle");
    expect(stepBody.preview?.badges?.some((b) => b.label === "Idle")).toBe(true);
    const cardTitles = stepBody.preview?.cards.map((c) => c.title) ?? [];
    expect(cardTitles).toEqual(["Intake DB Row", "Active Workers", "Quota & Recovery"]);
    const allActions =
      stepBody.preview?.cards.flatMap((c) => c.actions?.map((a) => a.action) ?? []) ?? [];
    expect(allActions).toContain("ReserveQuota");
    expect(allActions).toContain("StartPathValidate");
    expect(allActions).toContain("DiscardDb");
    expect(allActions).toContain("StaleRecoverDb");

    const previewRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vars: {
          ...(initState?.vars ?? {}),
          dbGenStatus: "generating",
          dbStartedAt: 1,
          regRunId: 1,
          quotaHeld: [1],
          staleOverwriteOccurred: true,
        },
      }),
    });
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as PreviewEvaluateResponse;
    expect(previewBody.source).toBe("view");
    expect(previewBody.warning).toBeUndefined();
    expect(
      previewBody.descriptor.badges?.some((b) => b.label === "Anomaly" && b.tone === "alarm"),
    ).toBe(true);
    expect(
      previewBody.descriptor.badges?.some(
        (b) => b.label === "Stale overwrite" && b.tone === "alarm",
      ),
    ).toBe(true);
  });

  it("evaluates real step-note-autosave.tla.ts preview(vars) via GET /play/step and POST /preview", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    const initStateId = initBody.initialStates[0]?.stateId ?? "";

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initStateId)}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;
    expect(stepBody.preview?.summary).toBe("Idle (clean)");
    expect(stepBody.preview?.cards.map((c) => c.title)).toEqual(["Note Editor", "Autosave Sync"]);

    const actions = stepBody.preview?.cards.flatMap((c) => c.actions ?? []) ?? [];
    expect(actions.some((a) => a.action === "edit" && a.signature === 'edit("v1")')).toBe(true);
    for (const actionName of [
      "timerFire",
      "flush",
      "retry",
      "saveSucceeded",
      "saveFailed",
      "unmount",
    ]) {
      expect(actions.some((a) => a.action === actionName)).toBe(true);
    }

    const previewRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vars: {
          draft: "v1",
          lastSaved: "v0",
          inFlight: null,
          status: "error",
          timerPending: false,
          unmounted: false,
        },
      }),
    });
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as PreviewEvaluateResponse;
    expect(previewBody.source).toBe("view");
    expect(previewBody.descriptor.summary).toBe("Save error");
    expect(previewBody.descriptor.badges?.some((b) => b.tone === "alarm")).toBe(true);
    expect(previewBody.descriptor.badges?.some((b) => b.label === "Unsaved changes")).toBe(true);
  });

  it("auto-groups state variables into fallback cards on a viewless fixture model", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-preview-fallback-"));
    tempDirs.push(tmpDir);
    const modelDir = path.join(tmpDir, "web/src/features/counter/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "counter.tla.ts"),
      [
        'let phase: "idle" | "done" = "idle";',
        "let count = 0;",
        "let meta: { ok: boolean } = { ok: true };",
        "export function inc(): void {",
        "  if (count >= 1) return;",
        "  count = count + 1;",
        '  phase = "done";',
        "}",
        "export function Bounded(): boolean { return count <= 1; }",
      ].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/counter/model/counter.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const previewRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vars: { phase: "idle", active: true, count: 2, meta: { ok: true } },
      }),
    });
    expect(previewRes.status).toBe(200);
    const body = (await previewRes.json()) as PreviewEvaluateResponse;
    expect(body.source).toBe("fallback");
    expect(body.warning).toBeUndefined();
    expect(body.descriptor.cards.map((c) => c.title)).toEqual([
      "Status & Flags",
      "Numbers & Counters",
      "Records & Collections",
    ]);

    const directFallback = buildFallbackPreview({});
    expect(directFallback.summary).toContain("Empty state");
    expect(directFallback.cards).toEqual([]);
  });

  it("rejects raw HTML, scripts, javascript: URIs, functions, prototype keys, and oversized payloads", () => {
    const htmlCases = [
      "<script>alert(1)</script>",
      "<iframe src='x'></iframe>",
      "<img src=x onerror=alert(1)>",
      "<svg onload=alert(1)>",
      "<b>bold</b>",
      "javascript:alert(1)",
      "click onclick=evil()",
      "end</div>",
    ];
    for (const payload of htmlCases) {
      expect(() =>
        validatePreviewDescriptor({
          summary: payload,
          cards: [],
        }),
      ).toThrow(/HTML|script/i);
    }

    // Function inside descriptor rejected
    expect(() =>
      validatePreviewDescriptor({
        summary: "ok",
        cards: [],
        extraFn: () => 1,
      }),
    ).toThrow(/non-JSON/i);

    // Prototype key rejected via evaluateStatePreview (runs in VM)
    const protoResult = evaluateStatePreview(
      { ok: true },
      'export const preview = () => JSON.parse(\'{"summary":"ok","cards":[],"__proto__":{"polluted":true}}\');',
    );
    expect(protoResult.source).toBe("fallback");
    expect(protoResult.warning).toMatch(/prohibited key/i);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // Non-finite number rejected
    const nanResult = evaluateStatePreview(
      { ok: true },
      'export const preview = () => ({ summary: "ok", cards: [], bad: NaN });',
    );
    expect(nanResult.source).toBe("fallback");
    expect(nanResult.warning).toMatch(/NaN|Infinity/i);

    // Oversized payload rejected (> 32 KB)
    const hugeCards = Array.from({ length: 12 }, (_, idx) => ({
      title: `Card ${idx}`,
      fields: Array.from({ length: 24 }, (_, fIdx) => ({
        label: `field_${fIdx}`,
        value: "x".repeat(150),
      })),
    }));
    const bytes = Buffer.byteLength(JSON.stringify({ summary: "huge", cards: hugeCards }), "utf8");
    expect(bytes).toBeGreaterThan(MAX_PREVIEW_BYTES);
    expect(() => validatePreviewDescriptor({ summary: "huge", cards: hugeCards })).toThrow(
      /bytes/i,
    );

    // Runaway infinite loop inside preview(vars) times out and falls back safely
    const loopResult = evaluateStatePreview(
      { ready: false },
      "export const preview = () => { while (true) {} };",
    );
    expect(loopResult.source).toBe("fallback");
    expect(loopResult.warning).toMatch(/failed|timed out/i);

    // import/require blocked in preview evaluation
    const requireResult = evaluateStatePreview(
      { ready: false },
      'const fs = require("node:fs"); export const preview = () => ({ summary: fs.readFileSync("/etc/passwd", "utf8"), cards: [] });',
    );
    expect(requireResult.source).toBe("fallback");
    expect(requireResult.warning).toMatch(/import\/require/i);
  });

  it("enforces 415/400/404 validation on POST /api/models/:id/preview", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    // 415 on non-JSON content-type
    const res415 = await app.request("/api/models/missing/preview", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "{}",
    });
    expect(res415.status).toBe(415);

    // 400 on invalid JSON body
    const res400Json = await app.request("/api/models/missing/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad",
    });
    expect(res400Json.status).toBe(400);

    // 400 on prohibited __proto__ key in vars
    const res400Proto = await app.request("/api/models/missing/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"vars":{"__proto__":{"polluted":true}}}',
    });
    expect(res400Proto.status).toBe(400);

    // 404 on unindexed model
    const res404 = await app.request("/api/models/unindexed-model/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vars: { a: 1 } }),
    });
    expect(res404.status).toBe(404);
  });

  it("never evaluates preview(vars) during bulk POST /api/check", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-preview-zero-check-"));
    tempDirs.push(tmpDir);
    const modelDir = path.join(tmpDir, ".agents/skills/verify-zero/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Zero.tla"),
      [
        "---- MODULE Zero ----",
        "EXTENDS Naturals",
        "VARIABLE x",
        "Init == x = 0",
        "Step == x < 3 /\\ x' = x + 1",
        "Next == Step",
        "Inv == x <= 3",
        "====",
      ].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Zero.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Inv"].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Zero.view.mjs"),
      [
        'export const title = "Zero Overhead";',
        'export const state = (v) => "x=" + v.x;',
        "export const preview = () => {",
        '  throw new Error("preview must never run during bulk check()");',
        "};",
      ].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-zero/model/Zero.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);
    const checkBody = (await checkRes.json()) as {
      diagnostics: Array<{ severity: string; message: string }>;
      snapshot: { stats: { distinctStates: number } };
    };
    expect(checkBody.snapshot.stats.distinctStates).toBe(4);
    expect(checkBody.diagnostics).toEqual([]);

    // Now on-demand preview endpoint runs preview() and safely falls back with the thrown error warning
    const previewRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vars: { x: 0 } }),
    });
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as PreviewEvaluateResponse;
    expect(previewBody.source).toBe("fallback");
    expect(previewBody.warning).toContain("preview must never run during bulk check()");
  });
});

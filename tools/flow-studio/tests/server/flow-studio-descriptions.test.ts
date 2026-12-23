import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import type {
  CheckResponse,
  ModelHealthReport,
  PlayInitialStatesResponse,
  PlayStepResponse,
  TddKitResponse,
} from "../../shared/snapshot.ts";

describe("Flow Studio plain-English descriptions (HTTP + Worker seam)", () => {
  const tempDirs: string[] = [];
  const disposers: Array<() => Promise<void>> = [];

  afterAll(async () => {
    for (const dispose of disposers) {
      await dispose();
    }
    for (const dir of tempDirs) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  async function makeTempApp() {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-desc-"));
    tempDirs.push(tmp);
    const created = createFlowStudioApp({ repoRoot: tmp });
    disposers.push(() => created.workerHost.dispose());
    return { tmp, ...created };
  }

  it("evaluates map-form stateDescriptions, actionDescriptions, and invariantDescriptions and returns them across check, play, and health", async () => {
    const { tmp, app } = await makeTempApp();
    const modelDir = path.join(tmp, "web/src/features/demo/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "order.tla.ts"),
      [
        `let status: "draft" | "paid" = "draft";`,
        `let retries: 0 | 1 = 0;`,
        "export function pay(): void {",
        `  if (status === "draft") status = "paid";`,
        "}",
        "export function bumpRetry(): void {",
        `  if (status === "draft" && retries === 0) retries = 1;`,
        "}",
        "export function ValidOrder(): boolean {",
        `  return status === "draft" || status === "paid";`,
        "}",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "order.view.mjs"),
      [
        `export const title = "Order Flow";`,
        `export const state = (v) => (v.status === "draft" ? "Draft Order" : "Paid Order");`,
        `export const group = (v) => (v.status === "draft" ? "Open" : "Closed");`,
        "export const stateDescriptions = {",
        `  "Draft Order": "The customer is still editing the order before checkout.",`,
        `  "Paid Order": "Payment succeeded and the order is locked.",`,
        "};",
        "export const actionDescriptions = {",
        `  pay: "Charges the customer and marks the order paid.",`,
        `  bumpRetry: "Records a retry attempt while staying in draft.",`,
        "};",
        "export const invariantDescriptions = {",
        `  ValidOrder: "Orders always remain in either draft or paid status.",`,
        "};",
      ].join("\n"),
      "utf8",
    );

    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: "web/src/features/demo/model/order.tla.ts" }),
    });
    expect(checkRes.status).toBe(200);
    const { snapshot } = (await checkRes.json()) as CheckResponse;

    expect(snapshot.schemaVersion).toBe(1);

    const draftNode = snapshot.quotientNodes.find((n) => n.label === "Draft Order");
    const paidNode = snapshot.quotientNodes.find((n) => n.label === "Paid Order");
    expect(draftNode?.description).toBe("The customer is still editing the order before checkout.");
    expect(draftNode?.descriptionSource).toBe("view");
    expect(paidNode?.description).toBe("Payment succeeded and the order is locked.");
    expect(paidNode?.descriptionSource).toBe("view");

    const retryLoop = draftNode?.selfLoopActions.find((a) => a.action === "bumpRetry");
    expect(retryLoop?.description).toBe("Records a retry attempt while staying in draft.");

    const payEdge = snapshot.quotientEdges.find((e) => e.actions.includes("pay"));
    expect(payEdge?.description).toBe("Charges the customer and marks the order paid.");
    expect(payEdge?.actionDescriptions).toEqual({
      pay: "Charges the customer and marks the order paid.",
    });

    const validInv = snapshot.invariants.find((inv) => inv.name === "ValidOrder");
    expect(validInv?.description).toBe("Orders always remain in either draft or paid status.");
    expect(validInv?.descriptionSource).toBe("view");

    const deadlockInv = snapshot.invariants.find((inv) => inv.name === "Deadlock");
    if (deadlockInv) {
      expect(deadlockInv.description).toMatch(/dead end/i);
      expect(deadlockInv.descriptionSource).toBe("fallback");
    }

    expect(snapshot.descriptionCoverage).toMatchObject({
      hasView: true,
      states: { covered: 2, total: 2, missing: [] },
      actions: { covered: 2, total: 2, missing: [] },
      invariants: { covered: 1, total: 1, missing: [] },
    });

    // Play mode step transitions include resolved descriptions
    const initRes = await app.request(
      `/api/models/${encodeURIComponent(snapshot.modelId)}/play/initial`,
    );
    expect(initRes.status).toBe(200);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    const firstStateId = initBody.initialStates[0].stateId;

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(snapshot.modelId)}/play/step/${encodeURIComponent(firstStateId)}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;
    const payTr = stepBody.enabledTransitions.find((t) => t.action === "pay");
    const retryTr = stepBody.enabledTransitions.find((t) => t.action === "bumpRetry");
    expect(payTr?.description).toBe("Charges the customer and marks the order paid.");
    expect(retryTr?.description).toBe("Records a retry attempt while staying in draft.");

    // Model health actions include resolved descriptions
    const healthRes = await app.request(
      `/api/models/${encodeURIComponent(snapshot.modelId)}/health`,
    );
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as ModelHealthReport;
    const payHealth = healthBody.actions.find((a) => a.action === "pay");
    const retryHealth = healthBody.actions.find((a) => a.action === "bumpRetry");
    expect(payHealth?.description).toBe("Charges the customer and marks the order paid.");
    expect(retryHealth?.description).toBe("Records a retry attempt while staying in draft.");
  });

  it("evaluates function-form descriptions, sanitizes unsafe HTML/script strings, and falls back safely on thrown errors", async () => {
    const { tmp, app } = await makeTempApp();
    const modelDir = path.join(tmp, "web/src/features/fn/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "gate.tla.ts"),
      [
        `let mode: "locked" | "open" = "locked";`,
        "export function unlock(): void {",
        `  if (mode === "locked") mode = "open";`,
        "}",
        "export function ping(): void {",
        `  if (mode === "locked") mode = "locked";`,
        "}",
        "export function SafeGate(): boolean {",
        `  return mode === "locked" || mode === "open";`,
        "}",
        "export function BadDescInv(): boolean {",
        `  return mode !== "open" || mode === "open";`,
        "}",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "gate.view.mjs"),
      [
        `export const title = "Gate Flow";`,
        `export const state = (v) => (v.mode === "locked" ? "Locked" : "Open");`,
        `export const step = (action) => (action === "ping" ? "keep gate locked" : action);`,
        "export const stateDescriptions = (bucket, vars) => {",
        `  if (bucket === "Locked") return "Gate is closed with mode=" + vars.mode + ".";`,
        `  return "<script>alert(1)</script>Open";`,
        "};",
        "export const actionDescriptions = (action, from, to) => {",
        `  if (action === "unlock") return "Moves gate from " + from.mode + " to " + to.mode + ".";`,
        `  throw new Error("boom");`,
        "};",
        "export const invariantDescriptions = (name) => {",
        `  if (name === "SafeGate") return "Ensures gate mode is always valid.";`,
        `  return "<img src=x onerror=alert(1)>";`,
        "};",
      ].join("\n"),
      "utf8",
    );

    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: "web/src/features/fn/model/gate.tla.ts" }),
    });
    expect(checkRes.status).toBe(200);
    const { snapshot } = (await checkRes.json()) as CheckResponse;

    const lockedNode = snapshot.quotientNodes.find((n) => n.label === "Locked");
    const openNode = snapshot.quotientNodes.find((n) => n.label === "Open");
    expect(lockedNode?.description).toBe("Gate is closed with mode=locked.");
    expect(lockedNode?.descriptionSource).toBe("view");
    // Unsafe HTML string was rejected and fell back safely
    expect(openNode?.descriptionSource).toBe("fallback");
    expect(openNode?.description).not.toContain("<script>");
    expect(openNode?.description).toMatch(/open/i);

    // Function-form actionDescriptions gets concrete fromVars/toVars
    const unlockEdge = snapshot.quotientEdges.find((e) => e.actions.includes("unlock"));
    expect(unlockEdge?.description).toBe("Moves gate from locked to open.");
    // Thrown error in actionDescriptions falls back cleanly using step() label + stutter summary
    const pingLoop = lockedNode?.selfLoopActions.find((a) => a.action === "ping");
    expect(pingLoop?.description).toBe("Keep gate locked (no state variables change).");

    const safeInv = snapshot.invariants.find((i) => i.name === "SafeGate");
    const badInv = snapshot.invariants.find((i) => i.name === "BadDescInv");
    expect(safeInv?.description).toBe("Ensures gate mode is always valid.");
    expect(safeInv?.descriptionSource).toBe("view");
    expect(badInv?.descriptionSource).toBe("fallback");
    expect(badInv?.description).not.toContain("<img");
    expect(badInv?.description).toMatch(/ensures that/i);
  });

  it("generates readable deterministic fallbacks for models with no view module (including Deadlock)", async () => {
    const { tmp, app } = await makeTempApp();
    const modelDir = path.join(tmp, ".agents/skills/verify-noview/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "NoView.tla"),
      [
        "---- MODULE NoView ----",
        "VARIABLES status, timerPending",
        `Init == status = "idle" /\\ timerPending = FALSE`,
        `StartTimer == status = "idle" /\\ timerPending = FALSE /\\ timerPending' = TRUE /\\ UNCHANGED status`,
        `FinishRun == timerPending = TRUE /\\ status' = "done" /\\ timerPending' = FALSE`,
        `Reset == status = "done" /\\ status' = "idle" /\\ timerPending' = FALSE`,
        "Next == StartTimer \\/ FinishRun \\/ Reset",
        `NoInvalidState == status \\in {"idle", "done"}`,
        "====",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "NoView.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT NoInvalidState"].join("\n"),
      "utf8",
    );

    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: ".agents/skills/verify-noview/model/NoView.tla" }),
    });
    expect(checkRes.status).toBe(200);
    const { snapshot } = (await checkRes.json()) as CheckResponse;

    expect(snapshot.descriptionCoverage?.hasView).toBe(false);
    for (const node of snapshot.quotientNodes) {
      expect(node.description).toMatch(/State where/i);
      expect(node.descriptionSource).toBe("fallback");
    }

    const deadlock = snapshot.invariants.find((i) => i.name === "Deadlock");
    expect(deadlock?.description).toBe(
      "The flow never gets stuck in an unintended dead end where no valid next step exists.",
    );
    expect(deadlock?.descriptionSource).toBe("fallback");

    const customInv = snapshot.invariants.find((i) => i.name === "NoInvalidState");
    expect(customInv?.description).toBe("Ensures that no invalid state holds.");
    expect(customInv?.descriptionSource).toBe("fallback");

    const startEdge = snapshot.quotientEdges.find((e) => e.actions.includes("StartTimer"));
    expect(startEdge?.description).toBe("Start timer (updates timer pending).");
    expect(startEdge?.actionDescriptions?.StartTimer).toBe("Start timer (updates timer pending).");
  });

  it("includes stateDescriptions, actionDescriptions, and invariantDescriptions in generated Tier A and Tier B TDD kit views", async () => {
    const { tmp, app } = await makeTempApp();
    const modelDir = path.join(tmp, ".agents/skills/verify-kit/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Simple.tla"),
      [
        "---- MODULE Simple ----",
        "VARIABLE phase",
        `Init == phase = "idle"`,
        `Begin == phase = "idle" /\\ phase' = "done"`,
        `Complete == phase = "done" /\\ UNCHANGED phase`,
        "Next == Begin \\/ Complete",
        `ValidPhase == phase \\in {"idle", "done"}`,
        "====",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "Simple.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT ValidPhase"].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "Simple.view.mjs"),
      [
        'export const title = "Simple Flow";',
        "export const state = (v) => v.phase;",
        "export const stateDescriptions = {",
        '  idle: "Authored idle state description.",',
        '  done: "Authored done state description.",',
        "};",
        "export const actionDescriptions = {",
        '  Begin: "Authored edge action description for Begin.",',
        '  Complete: "Authored self-loop description for Complete.",',
        "};",
        "export const invariantDescriptions = {",
        '  ValidPhase: "Authored invariant description for ValidPhase.",',
        "};",
      ].join("\n"),
      "utf8",
    );

    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: ".agents/skills/verify-kit/model/Simple.tla" }),
    });
    expect(checkRes.status).toBe(200);

    for (const tier of ["A", "B"] as const) {
      const kitRes = await app.request(
        `/api/models/${encodeURIComponent(".agents/skills/verify-kit/model/Simple.tla")}/tdd-kit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tier,
            targetDir: "web/src/features/kit-test",
            baseName: "simple",
          }),
        },
      );
      expect(kitRes.status).toBe(200);
      const kit = (await kitRes.json()) as TddKitResponse;
      const viewFile = kit.files.find((f) => f.role === "view");
      expect(viewFile?.content).toContain("export const stateDescriptions =");
      expect(viewFile?.content).toContain("export const actionDescriptions =");
      expect(viewFile?.content).toContain("export const invariantDescriptions =");
      expect(viewFile?.content).toContain("Begin");
      expect(viewFile?.content).toContain("ValidPhase");
      // For Tier A, a fresh starter view is emitted — verify authored edge & self-loop descriptions are preserved
      if (tier === "A") {
        expect(viewFile?.content).toContain("Authored edge action description for Begin.");
        expect(viewFile?.content).toContain("Authored self-loop description for Complete.");
      }
    }
  });

  it("loads authored plain-English descriptions with zero missing coverage for both real Kora models", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../../..");
    const created = createFlowStudioApp({ repoRoot });
    disposers.push(() => created.workerHost.dispose());

    const models = [
      ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla",
      "web/src/features/progress/model/step-note-autosave.tla.ts",
    ];

    for (const modelId of models) {
      const checkRes = await created.app.request("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId }),
      });
      expect(checkRes.status).toBe(200);
      const { snapshot, diagnostics } = (await checkRes.json()) as CheckResponse;
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(snapshot.descriptionCoverage?.hasView).toBe(true);
      expect(snapshot.descriptionCoverage?.states.missing).toEqual([]);
      expect(snapshot.descriptionCoverage?.actions.missing).toEqual([]);
      expect(snapshot.descriptionCoverage?.invariants.missing).toEqual([]);
      expect(
        snapshot.quotientNodes.every((n) => n.description && n.descriptionSource === "view"),
      ).toBe(true);
      expect(
        snapshot.invariants.every((i) => i.description && i.descriptionSource === "view"),
      ).toBe(true);
      expect(snapshot.quotientEdges.every((e) => e.description && e.actionDescriptions)).toBe(true);
    }
  });
});

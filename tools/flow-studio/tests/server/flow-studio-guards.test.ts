import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import type { PlayInitialStatesResponse, PlayStepResponse } from "../../shared/snapshot.ts";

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

describe("Flow Studio Disabled-action Guard Explanations (#199)", () => {
  it("explains disabled actions on real IntakeGeneration.tla with TLA+ guards and live values", async () => {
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
    const initStateId = initBody.initialStates[0]?.stateId;
    expect(initStateId).toBeDefined();

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initStateId ?? "")}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;

    const disabled = stepBody.disabledActions ?? [];
    expect(disabled.length).toBeGreaterThan(0);

    // Sorted alphabetically by action name
    const names = disabled.map((d) => d.action);
    const sortedNames = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(names).toEqual(sortedNames);

    // Enabled actions from Init (like ReserveQuota, DiscardDb) must NOT appear in disabledActions
    const enabledNames = new Set(stepBody.enabledTransitions.map((t) => t.action));
    for (const action of names) {
      expect(enabledNames.has(action)).toBe(false);
    }

    // StaleRecoverDb is disabled at Init because dbGenStatus = "idle" /= "generating"
    const staleRecover = disabled.find((d) => d.action === "StaleRecoverDb");
    expect(staleRecover).toBeDefined();
    const genStatusGuard = staleRecover?.guards.find((g) =>
      g.expression.includes('dbGenStatus = "generating"'),
    );
    expect(genStatusGuard).toBeDefined();
    expect(genStatusGuard?.satisfied).toBe(false);
    expect(genStatusGuard?.liveValues.dbGenStatus).toBe("idle");

    // StartPathValidate is disabled at Init because dbHasDraft = FALSE
    const startPath = disabled.find((d) => d.action === "StartPathValidate");
    expect(startPath).toBeDefined();
    const draftGuard = startPath?.guards.find((g) => g.expression.includes("dbHasDraft = TRUE"));
    expect(draftGuard).toBeDefined();
    expect(draftGuard?.satisfied).toBe(false);
    expect(draftGuard?.liveValues.dbHasDraft).toBe(false);

    // Parameterized action ClaimGenerationSuccess(r) has guards extracted without crashing
    const claim = disabled.find((d) => d.action === "ClaimGenerationSuccess");
    expect(claim).toBeDefined();
    expect(claim?.guards.some((g) => g.expression.includes('runPc[r] = "reserved"'))).toBe(true);
    const claimParamGuard = claim?.guards.find((g) =>
      g.expression.includes('runPc[r] = "reserved"'),
    );
    expect(claimParamGuard?.satisfied).toBeNull();
    expect(claimParamGuard?.liveValues).toHaveProperty("runPc");
  });

  it("explains disabled actions on real step-note-autosave.tla.ts and skips invariant functions", async () => {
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
    const initStateId = initBody.initialStates[0]?.stateId;
    expect(initStateId).toBeDefined();

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initStateId ?? "")}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;

    const disabled = stepBody.disabledActions ?? [];
    const names = disabled.map((d) => d.action);

    // Invariants must never show up as disabled actions
    expect(names).not.toContain("SavingStatusExplained");
    expect(names).not.toContain("SavedMatchesDraft");
    expect(names).not.toContain("IdleNoInFlight");
    expect(names).not.toContain("NoTimerWhileUnmounted");

    // saveSucceeded, saveFailed, and timerFire are blocked at Init
    const saveSucceeded = disabled.find((d) => d.action === "saveSucceeded");
    expect(saveSucceeded).toBeDefined();
    const inFlightGuard = saveSucceeded?.guards.find((g) =>
      g.expression.includes("inFlight !== null"),
    );
    expect(inFlightGuard).toBeDefined();
    expect(inFlightGuard?.satisfied).toBe(false);
    expect(inFlightGuard?.liveValues.inFlight).toBeNull();

    const timerFire = disabled.find((d) => d.action === "timerFire");
    expect(timerFire).toBeDefined();
    const timerGuard = timerFire?.guards.find((g) => g.expression === "timerPending");
    expect(timerGuard).toBeDefined();
    expect(timerGuard?.satisfied).toBe(false);
    expect(timerGuard?.liveValues.timerPending).toBe(false);

    const notUnmountedGuard = timerFire?.guards.find((g) => g.expression === "!(unmounted)");
    expect(notUnmountedGuard).toBeDefined();
    expect(notUnmountedGuard?.satisfied).toBe(true);
    expect(notUnmountedGuard?.liveValues.unmounted).toBe(false);
  });

  it("supports sandboxed explainDisabled(action, vars) from sibling .view.mjs and blocks import/require", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-guards-view-"));
    tempDirs.push(tmpDir);
    const modelDir = path.join(tmpDir, ".agents/skills/verify-gate/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Gate.tla"),
      [
        "---- MODULE Gate ----",
        "EXTENDS Naturals",
        "VARIABLE open, attempts",
        "Init == open = FALSE /\\ attempts = 0",
        "Open == ~open /\\ open' = TRUE /\\ UNCHANGED attempts",
        "Proceed == open /\\ attempts < 3 /\\ attempts' = attempts + 1 /\\ UNCHANGED open",
        "Next == Open \\/ Proceed",
        "Inv == attempts <= 3",
        "====",
      ].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Gate.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Inv"].join("\n"),
    );
    await fs.writeFile(
      path.join(modelDir, "Gate.view.mjs"),
      [
        'export const title = "Gate";',
        'export const state = (v) => (v.open ? "Open" : "Closed");',
        "export const explainDisabled = (action, vars) => {",
        '  if (action === "Proceed" && !vars.open) {',
        '    return "Unlock the gate before proceeding (attempts=" + vars.attempts + ").";',
        "  }",
        '  return "";',
        "};",
      ].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-gate/model/Gate.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    const initStateId = initBody.initialStates[0]?.stateId ?? "";

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initStateId)}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;

    expect(stepBody.disabledActions).toHaveLength(1);
    const proceed = stepBody.disabledActions?.[0];
    expect(proceed?.action).toBe("Proceed");
    expect(proceed?.customReason).toBe("Unlock the gate before proceeding (attempts=0).");
    expect(proceed?.guards).toEqual([
      {
        expression: "open",
        satisfied: false,
        liveValues: { open: false },
      },
      {
        expression: "attempts < 3",
        satisfied: true,
        liveValues: { attempts: 0 },
      },
    ]);

    // Verify sandbox blocks unsafe require/import in viewSource override
    const unsafeCheck = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId,
        viewSource:
          'const fs = require("node:fs"); export const explainDisabled = () => fs.readFileSync("/etc/passwd", "utf8");',
      }),
    });
    expect(unsafeCheck.status).toBe(200);

    const unsafeStepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initStateId)}`,
    );
    expect(unsafeStepRes.status).toBe(200);
    const unsafeStepBody = (await unsafeStepRes.json()) as PlayStepResponse;
    expect(unsafeStepBody.disabledActions?.[0]?.customReason).toBeUndefined();
    expect(unsafeStepBody.disabledActions?.[0]?.guards.length).toBe(2);
  });

  it("ignores prototype pollution and runaway loops inside explainDisabled sandbox", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-guards-sec-"));
    tempDirs.push(tmpDir);
    const modelDir = path.join(tmpDir, ".agents/skills/verify-loop/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "Loop.tla"),
      [
        "---- MODULE Loop ----",
        "VARIABLE ready",
        "Init == ready = FALSE",
        "Go == ready /\\ ready' = FALSE",
        "Next == Go",
        "====",
      ].join("\n"),
    );
    await fs.writeFile(path.join(modelDir, "Loop.cfg"), ["INIT Init", "NEXT Next"].join("\n"));
    await fs.writeFile(
      path.join(modelDir, "Loop.view.mjs"),
      [
        "export function explainDisabled(action, vars) {",
        "  try { vars.constructor.prototype.polluted = true; } catch {}",
        "  while (true) {}",
        "}",
      ].join("\n"),
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-loop/model/Loop.tla";
    await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    const initRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/play/initial`);
    const initBody = (await initRes.json()) as PlayInitialStatesResponse;
    const initStateId = initBody.initialStates[0]?.stateId ?? "";

    const stepRes = await app.request(
      `/api/models/${encodeURIComponent(modelId)}/play/step/${encodeURIComponent(initStateId)}`,
    );
    expect(stepRes.status).toBe(200);
    const stepBody = (await stepRes.json()) as PlayStepResponse;
    expect(stepBody.disabledActions?.[0]?.action).toBe("Go");
    expect(stepBody.disabledActions?.[0]?.customReason).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

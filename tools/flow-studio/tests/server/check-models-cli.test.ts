import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

const FLOW_STUDIO_ROOT = path.resolve(import.meta.dirname, "../..");
const REPO_ROOT = path.resolve(FLOW_STUDIO_ROOT, "../..");
const TSX_BIN = path.join(FLOW_STUDIO_ROOT, "node_modules/.bin/tsx");
const CLI_PATH = path.join(FLOW_STUDIO_ROOT, "cli/check-models.ts");

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "flow-studio-cli-"));
  tempDirs.push(dir);
  return dir;
}

async function invokeCli(args: string[]): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
}> {
  try {
    const { stdout, stderr } = await execFileAsync(TSX_BIN, [CLI_PATH, ...args], {
      cwd: FLOW_STUDIO_ROOT,
      timeout: 30_000,
    });
    return { exitCode: 0, stdout, stderr };
  } catch (err) {
    const execErr = err as { code?: number; stdout?: string; stderr?: string };
    return {
      exitCode: typeof execErr.code === "number" ? execErr.code : 1,
      stdout: execErr.stdout ?? "",
      stderr: execErr.stderr ?? "",
    };
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("check:models CLI seam", () => {
  it("exits 0 and prints summary when all fixture models pass", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, "web/src/features/demo/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "toggle.tla.ts"),
      [
        `let mode: "off" | "on" = "off";`,
        "export function toggle(): void {",
        `  mode = mode === "off" ? "on" : "off";`,
        "}",
        "export function ValidMode(): boolean {",
        `  return mode === "off" || mode === "on";`,
        "}",
      ].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("[PASS]");
    expect(result.stdout).toContain("toggle.tla.ts");
    expect(result.stdout).toContain("2 states");
    expect(result.stdout).toContain("1/1 invariants hold");
    expect(result.stdout).toContain("Summary: 1/1 models passed.");
  }, 30_000);

  it("exits non-zero with concise counterexample trace when an invariant fails", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, "web/src/features/demo/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "broken.tla.ts"),
      [
        `let stage: "idle" | "active" | "corrupt" = "idle";`,
        "export function start(): void {",
        `  if (stage === "idle") stage = "active";`,
        "}",
        "export function corrupt(): void {",
        `  if (stage === "active") stage = "corrupt";`,
        "}",
        "export function NeverCorrupt(): boolean {",
        `  return stage !== "corrupt";`,
        "}",
      ].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("[FAIL]");
    expect(result.stderr).toContain("NeverCorrupt");
    expect(result.stderr).toContain("Counterexample for NeverCorrupt");
    expect(result.stderr).toContain(`stage="corrupt"`);
    expect(result.stderr).toContain("1 failed");
  }, 30_000);

  it("discovers and verifies all real Kora models (IntakeGeneration + step-note-autosave) with zero description warnings", async () => {
    const result = await invokeCli(["--root", REPO_ROOT]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("IntakeGeneration.tla");
    expect(result.stdout).toContain("3,169 states");
    expect(result.stdout).toContain("3/3 scenarios pass");
    expect(result.stdout).toContain("step-note-autosave.tla.ts");
    expect(result.stdout).toContain("84 states");
    expect(result.stdout).toContain("4/4 invariants hold");
    expect(result.stdout).not.toMatch(/missing (state|action|invariant) description/i);
  }, 30_000);

  it("emits non-blocking [WARN] lines (exit 0) when a model with a view module omits authored descriptions", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, "web/src/features/desc-warn/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "ticket.tla.ts"),
      [
        `let status: "open" | "closed" = "open";`,
        "export function close(): void {",
        `  if (status === "open") status = "closed";`,
        "}",
        "export function ValidStatus(): boolean {",
        `  return status === "open" || status === "closed";`,
        "}",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "ticket.view.mjs"),
      [
        `export const title = "Ticket Flow";`,
        `export const state = (v) => (v.status === "open" ? "Open Ticket" : "Closed Ticket");`,
        "export const stateDescriptions = {",
        `  "Open Ticket": "The ticket is awaiting resolution.",`,
        "};",
      ].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("[PASS]");
    expect(result.stdout).toMatch(/\[WARN\].*missing state description.*Closed Ticket/i);
    expect(result.stdout).toMatch(/\[WARN\].*missing action description.*close/i);
    expect(result.stdout).toMatch(/\[WARN\].*missing invariant description.*ValidStatus/i);
  }, 30_000);

  it("exits 1 when a named positive scenario fails", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, "web/src/features/demo/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "flow.tla.ts"),
      [
        `let mode: "idle" | "done" = "idle";`,
        "export function finish(): void {",
        `  if (mode === "idle") mode = "done";`,
        "}",
        "export function ValidMode(): boolean {",
        `  return mode === "idle" || mode === "done";`,
        "}",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "flow.view.mjs"),
      [
        `export const title = "Scenario Fail Fixture";`,
        "export const state = (v) => v.mode;",
        "export const scenarios = [",
        `  { name: "Unreachable approval", reach: (v) => v.mode === "approved" },`,
        "];",
      ].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("[FAIL]");
    expect(result.stderr).toContain("Unreachable approval");
  }, 30_000);

  it("exits 1 when an action is dead (coverage generated === 0)", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, ".agents/skills/verify-dead/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "DeadAction.tla"),
      [
        "---- MODULE DeadAction ----",
        "VARIABLE s",
        `Init == s = "idle"`,
        `Start == s = "idle" /\\ s' = "done"`,
        `NeverEnabled == s = "impossible" /\\ s' = "done"`,
        "Next == Start \\/ NeverEnabled",
        `Valid == s \\in {"idle", "done"}`,
        "====",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "DeadAction.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Valid", "CHECK_DEADLOCK FALSE"].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("[FAIL]");
    expect(result.stderr).toContain("dead action");
    expect(result.stderr).toContain("NeverEnabled");
  }, 30_000);

  it("exits 0 with [WARN] on stuttering and BFS-shadowed actions", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, ".agents/skills/verify-warn/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "WarnAction.tla"),
      [
        "---- MODULE WarnAction ----",
        "VARIABLE s",
        `Init == s = "a"`,
        `Direct == s = "a" /\\ s' = "b"`,
        `Shadow == s = "a" /\\ s' = "b"`,
        `Stutter == s = "b" /\\ UNCHANGED s`,
        "Next == Direct \\/ Shadow \\/ Stutter",
        `Valid == s \\in {"a", "b"}`,
        "====",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "WarnAction.cfg"),
      ["INIT Init", "NEXT Next", "INVARIANT Valid"].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("[PASS]");
    expect(result.stdout).toContain("[WARN]");
    expect(result.stdout).toContain("Stutter");
    expect(result.stdout).toContain("Shadow");
  }, 30_000);

  it("exits 0 with [WARN] listing actions not exercised by any passing scenario", async () => {
    const tmp = await makeTempDir();
    const modelDir = path.join(tmp, "web/src/features/cov/model");
    await fs.mkdir(modelDir, { recursive: true });
    await fs.writeFile(
      path.join(modelDir, "cov.tla.ts"),
      [
        `let mode: "idle" | "done" = "idle";`,
        "export function finish(): void {",
        `  if (mode === "idle") mode = "done";`,
        "}",
        "export function reset(): void {",
        `  if (mode === "done") mode = "idle";`,
        "}",
        "export function ValidMode(): boolean {",
        `  return mode === "idle" || mode === "done";`,
        "}",
      ].join("\n"),
      "utf8",
    );
    await fs.writeFile(
      path.join(modelDir, "cov.view.mjs"),
      [
        `export const title = "Coverage Demo";`,
        `export const state = (v) => v.mode;`,
        `export const scenarios = [`,
        `  { name: "Finish only", steps: ["finish"], expect: (v) => v.mode === "done" },`,
        `];`,
      ].join("\n"),
      "utf8",
    );

    const result = await invokeCli(["--root", tmp]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("[PASS]");
    expect(result.stdout).toContain(
      "[WARN] Coverage Demo: scenario coverage 1/2 — action(s) not exercised by any scenario: reset.",
    );
  }, 30_000);
});

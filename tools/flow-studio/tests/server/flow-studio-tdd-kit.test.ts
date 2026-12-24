import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import { createUnifiedDiff } from "../../server/tdd-kit.ts";
import type { TddKitResponse } from "../../shared/snapshot.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const tempDirs: string[] = [];
const hostsToDispose: Array<{ dispose(): Promise<void> }> = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function assertValidTsSyntax(filePath: string, content: string): void {
  const result = ts.transpileModule(content, {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      strict: true,
      isolatedModules: true,
      verbatimModuleSyntax: true,
    },
  });
  const errors = (result.diagnostics ?? []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error,
  );
  const summary = errors
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
    .join("; ");
  expect(errors, `TypeScript diagnostics in ${filePath}: ${summary}`).toHaveLength(0);
}

afterEach(async () => {
  for (const host of hostsToDispose.splice(0)) {
    await host.dispose();
  }
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("Narrow test-file write allowlist (#202)", () => {
  it("allows *.machine.test.ts and *.model.test.ts ONLY under api/src/ and web/src/ with create: true conflict protection", async () => {
    const tmpDir = await makeTempDir("flow-studio-allowlist-");
    const outsideDir = await makeTempDir("flow-studio-outside-");

    await fs.mkdir(path.join(tmpDir, "api/src/flows"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, "web/src/flows"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, ".agents/skills/verify-demo/model"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, "tools/flow-studio/tests"), { recursive: true });

    // Create symlink escape targets
    const outsideFile = path.join(outsideDir, "escape.machine.test.ts");
    await fs.writeFile(outsideFile, "// outside", "utf8");
    const disallowedSkillsFile = path.join(
      tmpDir,
      ".agents/skills/verify-demo/model/target.machine.test.ts",
    );
    await fs.writeFile(disallowedSkillsFile, "// skills target", "utf8");
    const plainTestFile = path.join(tmpDir, "api/src/flows/plain.test.ts");
    await fs.writeFile(plainTestFile, "// plain test", "utf8");

    await fs.symlink(outsideFile, path.join(tmpDir, "api/src/flows/link-out.machine.test.ts"));
    await fs.symlink(
      disallowedSkillsFile,
      path.join(tmpDir, "api/src/flows/link-skills.machine.test.ts"),
    );
    await fs.symlink(plainTestFile, path.join(tmpDir, "api/src/flows/link-plain.model.test.ts"));

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    // Allowed test files succeed with create: true and conflict (409) on second create
    for (const allowed of [
      "api/src/flows/demo.machine.test.ts",
      "api/src/flows/demo.model.test.ts",
      "web/src/flows/demo.machine.test.ts",
      "web/src/flows/demo.model.test.ts",
    ]) {
      const createRes = await app.request("/api/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: allowed, content: "// test\n", create: true }),
      });
      expect(createRes.status, `Expected 200 for ${allowed}`).toBe(200);

      const conflictRes = await app.request("/api/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: allowed, content: "// overwrite\n", create: true }),
      });
      expect(conflictRes.status, `Expected 409 for duplicate create ${allowed}`).toBe(409);
    }

    // Disallowed extensions, roots, traversals, and symlink escapes return 403
    const rejected = [
      "api/src/flows/plain.ts",
      "api/src/flows/plain.test.ts",
      "web/src/flows/plain.spec.ts",
      "web/src/flows/comp.tsx",
      "web/src/flows/demo.covering-traces.json",
      ".agents/skills/verify-demo/model/demo.machine.test.ts",
      ".agents/skills/verify-demo/model/demo.model.test.ts",
      "tools/flow-studio/tests/demo.model.test.ts",
      "tools/flow-studio/tests/demo.machine.test.ts",
      "api/src/../../escape.machine.test.ts",
      "api/src/flows/link-out.machine.test.ts",
      "api/src/flows/link-skills.machine.test.ts",
      "api/src/flows/link-plain.model.test.ts",
    ];
    for (const badPath of rejected) {
      const res = await app.request("/api/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: badPath, content: "// nope\n", create: true, force: true }),
      });
      expect(res.status, `Expected 403 for ${badPath}`).toBe(403);
    }
  });
});

describe("TDD Kit Generator API (#202)", () => {
  it("computes deterministic unified diffs", () => {
    const newDiff = createUnifiedDiff("web/src/a.machine.ts", null, "line1\nline2\n");
    expect(newDiff).toContain("--- /dev/null");
    expect(newDiff).toContain("+++ b/web/src/a.machine.ts");
    expect(newDiff).toContain("+line1");

    const editDiff = createUnifiedDiff(
      "web/src/a.machine.ts",
      "const a = 1;\nconst b = 2;\n",
      "const a = 1;\nconst b = 3;\n",
    );
    expect(editDiff).toContain("--- a/web/src/a.machine.ts");
    expect(editDiff).toContain("-const b = 2;");
    expect(editDiff).toContain("+const b = 3;");

    expect(createUnifiedDiff("web/src/a.machine.ts", "same\n", "same\n")).toBe("");
  });

  it("generates Tier A Red-first Vitest TDD kit for real step-note-autosave.tla.ts without writing to disk", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = "web/src/features/progress/model/step-note-autosave.tla.ts";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const dryTargetDir = "web/src/features/flows/__nonexistent-tdd-kit-test__";
    const kitRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/tdd-kit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tier: "A",
        targetDir: dryTargetDir,
        baseName: "note-autosave-kit",
        includePropertyAdapter: true,
      }),
    });
    expect(kitRes.status).toBe(200);
    const kit = (await kitRes.json()) as TddKitResponse;

    expect(kit.tier).toBe("A");
    expect(kit.sourceKind).toBe("tla-ts");
    expect(kit.includePropertyAdapter).toBe(true);
    expect(kit.files.map((f) => path.posix.basename(f.path))).toEqual([
      "note-autosave-kit.machine.ts",
      "note-autosave-kit.tla.ts",
      "note-autosave-kit.view.mjs",
      "note-autosave-kit.machine.test.ts",
    ]);

    // All Tier A files in web/src/... are writable and NEW
    expect(kit.files.every((f) => f.writable && !f.existsOnDisk && !f.exportOnly)).toBe(true);

    // Every generated TypeScript file passes syntax/transpile diagnostics cleanly
    for (const file of kit.files) {
      if (file.path.endsWith(".ts")) {
        assertValidTsSyntax(file.path, file.content);
      }
      expect(file.diff).toContain("--- /dev/null");
      expect(file.diff).toContain(`+++ b/${file.path}`);
    }

    const machine = kit.files.find((f) => f.role === "machine");
    expect(machine?.content).toContain("export function stepNoteAutosaveKit");
    expect(machine?.content).toContain("export function transitionNoteAutosaveKit");
    expect(machine?.content).toContain("throw new NotImplementedError");

    const tlaTs = kit.files.find((f) => f.role === "tla-ts");
    expect(tlaTs?.content).toContain("stepNoteAutosaveKit");
    expect(tlaTs?.content).toContain('./note-autosave-kit.machine.ts"');

    // Tier A preserves authored .view.mjs verbatim instead of replacing it with an empty starter
    const viewFile = kit.files.find((f) => f.role === "view");
    expect(viewFile?.label).toBe("View module (.view.mjs)");
    expect(viewFile?.content).toContain("export const stateDescriptions =");
    expect(viewFile?.content).toContain("export const actors =");
    expect(viewFile?.content).toContain("export const preview =");
    expect(viewFile?.content).toContain("export const scenarios =");
    expect(viewFile?.content).not.toContain("export const scenarios = [];");

    const testFile = kit.files.find((f) => f.role === "test");
    expect(testFile?.content).toContain(
      "1. Exhaustive bounded invariants via stepNoteAutosaveKit (GREEN)",
    );
    expect(testFile?.content).toContain(
      "2. Shortest-path state/action effects via transitionNoteAutosaveKit (RED)",
    );
    expect(testFile?.content).toContain("3. Saved scenarios & counterexample regressions");
    expect(testFile?.content).toContain(
      "4. Property-based stateful adapter (RED stub — fast-check)",
    );

    // Covering traces include buckets, non-stuttering actions, and saved positive scenarios
    expect(kit.coveringTraces.some((t) => t.kind === "bucket")).toBe(true);
    expect(kit.coveringTraces.some((t) => t.kind === "action")).toBe(true);
    expect(kit.coveringTraces.some((t) => t.kind === "scenario")).toBe(true);

    // Handoff markdown includes state stats, invariants, and commands
    expect(kit.handoffMarkdown).toContain("# Spec Handoff:");
    expect(kit.handoffMarkdown).toContain("SavedMatchesDraft");
    expect(kit.handoffMarkdown).toContain("check:models");
    expect(kit.handoffMarkdown).toContain("vitest run");

    // Non-destructive guarantee: targetDir must NOT exist on disk
    await expect(fs.stat(path.join(REPO_ROOT, dryTargetDir))).rejects.toThrow();

    // Respects includePropertyAdapter: false
    const noPropRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/tdd-kit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tier: "A",
        targetDir: dryTargetDir,
        baseName: "note-autosave-kit",
        includePropertyAdapter: false,
      }),
    });
    const noPropKit = (await noPropRes.json()) as TddKitResponse;
    const noPropTest = noPropKit.files.find((f) => f.role === "test");
    expect(noPropTest?.content).not.toContain("4. Property-based stateful adapter");
  }, 30_000);

  it("generates Tier B ActionDriver skeleton and export-only ITF fixture for real IntakeGeneration.tla", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const modelId = ".agents/skills/verify-intake-generation/model/IntakeGeneration.tla";
    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const kitRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/tdd-kit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(kitRes.status).toBe(200);
    const kit = (await kitRes.json()) as TddKitResponse;

    expect(kit.tier).toBe("B");
    expect(kit.targetDir).toBe("web/src/features/flows/intake-generation");
    expect(kit.files.map((f) => path.posix.basename(f.path))).toEqual([
      "IntakeGeneration.tla",
      "IntakeGeneration.cfg",
      "IntakeGeneration.view.mjs",
      "IntakeGeneration.covering-traces.json",
      "IntakeGeneration.model.test.ts",
    ]);

    const fixture = kit.files.find((f) => f.role === "covering-traces");
    expect(fixture?.exportOnly).toBe(true);
    expect(fixture?.writable).toBe(false);
    const parsedItf = JSON.parse(fixture?.content ?? "{}") as {
      "#meta"?: { format?: string };
      vars?: string[];
      states?: unknown[];
      traces?: unknown[];
    };
    expect(parsedItf["#meta"]?.format).toBe("ITF");
    expect(Array.isArray(parsedItf.vars)).toBe(true);
    expect(Array.isArray(parsedItf.states)).toBe(true);
    expect((parsedItf.traces ?? []).length).toBeGreaterThanOrEqual(1);

    const modelTest = kit.files.find((f) => f.role === "test");
    expect(modelTest?.writable).toBe(true);
    assertValidTsSyntax(
      modelTest?.path ?? "IntakeGeneration.model.test.ts",
      modelTest?.content ?? "",
    );
    expect(modelTest?.content).toContain("ActionDriver");
    expect(modelTest?.content).toContain("throw new NotImplementedError");

    // Source-binding checklist in handoffMarkdown references real api/src files
    expect(kit.handoffMarkdown).toContain("## Source-Binding Checklist");
    expect(kit.handoffMarkdown).toContain("api/src/modules/intakes/intakes.service.ts");
  }, 30_000);

  it("generates a starter .view.mjs stub for Tier A models that have no authored view", async () => {
    const tmpDir = await makeTempDir("flow-studio-tdd-noview-");
    const modelDir = path.join(tmpDir, "web/src/features/demo/model");
    await fs.mkdir(modelDir, { recursive: true });
    const modelId = "web/src/features/demo/model/toggle.tla.ts";
    await fs.writeFile(
      path.join(tmpDir, modelId),
      [
        "let open: boolean = false;",
        "export function toggle(): void {",
        "  open = !open;",
        "}",
        "export function ValidBool(): boolean {",
        "  return open === true || open === false;",
        "}",
      ].join("\n"),
      "utf8",
    );

    const { app, workerHost } = createFlowStudioApp({ repoRoot: tmpDir });
    hostsToDispose.push(workerHost);

    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId }),
    });
    expect(checkRes.status).toBe(200);

    const kitRes = await app.request(`/api/models/${encodeURIComponent(modelId)}/tdd-kit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier: "A" }),
    });
    expect(kitRes.status).toBe(200);
    const kit = (await kitRes.json()) as TddKitResponse;
    const viewFile = kit.files.find((f) => f.role === "view");
    expect(viewFile?.label).toBe("View module stub (.view.mjs)");
    expect(viewFile?.content).toContain("export const stateDescriptions =");
    expect(viewFile?.content).toContain("export const actionDescriptions =");
    expect(viewFile?.content).toContain("export const invariantDescriptions =");
    expect(viewFile?.content).toContain("export const scenarios = [];");
  });

  it("validates modelId existence, JSON body, and Content-Type on POST /api/models/:id/tdd-kit", async () => {
    const { app, workerHost } = createFlowStudioApp({ repoRoot: REPO_ROOT });
    hostsToDispose.push(workerHost);

    const missingRes = await app.request("/api/models/nonexistent/tdd-kit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(missingRes.status).toBe(404);

    const badTypeRes = await app.request("/api/models/nonexistent/tdd-kit", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "{}",
    });
    expect(badTypeRes.status).toBe(415);

    const badTierRes = await app.request("/api/models/nonexistent/tdd-kit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier: "Z" }),
    });
    expect(badTierRes.status).toBe(400);
  });
});

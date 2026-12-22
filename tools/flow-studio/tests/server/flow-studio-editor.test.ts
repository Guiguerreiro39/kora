import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFlowStudioApp } from "../../server/app.ts";
import type {
  CheckCancelledResponse,
  CheckResponse,
  FileConflictResponse,
  FileReadResponse,
  FileWriteResponse,
  ModelsResponse,
} from "../../shared/snapshot.ts";

describe("Flow Studio editor API, multi-file in-memory checks, cancellation & guardrails", () => {
  let tmpDir = "";
  let outsideDir = "";
  let app: ReturnType<typeof createFlowStudioApp>["app"];
  let disposeWorker: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kora-flow-editor-test-"));
    outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), "kora-flow-outside-"));

    // Create allowed directories & sample files across all allowed roots/extensions
    await fs.mkdir(path.join(tmpDir, "api", "src", "counter"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, "web", "src", "features", "notes"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, ".agents", "skills", "verify-demo", "model"), {
      recursive: true,
    });
    await fs.mkdir(path.join(tmpDir, "tools", "flow-studio", "models"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, "docs"), { recursive: true });
    await fs.mkdir(path.join(tmpDir, "web", "public"), { recursive: true });

    // Multi-file TS model: counter.tla.ts importing counter.machine.ts
    await fs.writeFile(
      path.join(tmpDir, "api", "src", "counter", "counter.machine.ts"),
      `export interface CounterState {
  count: number;
}

export function stepCounter(s: CounterState): CounterState {
  if (s.count >= 2) {
    return s;
  }
  return { count: s.count + 1 };
}
`,
      "utf8",
    );

    await fs.writeFile(
      path.join(tmpDir, "api", "src", "counter", "counter.tla.ts"),
      `import { stepCounter, type CounterState } from "./counter.machine.ts";

let state: CounterState = { count: 0 };

export const inc = () => {
  state = stepCounter(state);
};

export const Bounded = () => state.count <= 2;
`,
      "utf8",
    );

    // TLA+ model + cfg + view.mjs in .agents/skills
    await fs.writeFile(
      path.join(tmpDir, ".agents", "skills", "verify-demo", "model", "Demo.tla"),
      `---- MODULE Demo ----
EXTENDS Integers
VARIABLES x
Init == x = 0
Next == x' = IF x < 3 THEN x + 1 ELSE 0
Inv == x <= 3
====
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(tmpDir, ".agents", "skills", "verify-demo", "model", "Demo.cfg"),
      `INIT Init
NEXT Next
INVARIANT Inv
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(tmpDir, ".agents", "skills", "verify-demo", "model", "Demo.view.mjs"),
      `export const title = "Demo Model";
export const state = (v) => "x=" + v.x;
`,
      "utf8",
    );

    // Large combinatorial TLA+ model for cancellation and timeout/state-cap tests
    await fs.writeFile(
      path.join(tmpDir, ".agents", "skills", "verify-demo", "model", "Heavy.tla"),
      `---- MODULE Heavy ----
EXTENDS Integers
VARIABLES a, b, c, d, e
Init == a = 0 /\\ b = 0 /\\ c = 0 /\\ d = 0 /\\ e = 0
Next ==
  \\/ (a < 15 /\\ a' = a + 1 /\\ UNCHANGED <<b, c, d, e>>)
  \\/ (b < 15 /\\ b' = b + 1 /\\ UNCHANGED <<a, c, d, e>>)
  \\/ (c < 15 /\\ c' = c + 1 /\\ UNCHANGED <<a, b, d, e>>)
  \\/ (d < 15 /\\ d' = d + 1 /\\ UNCHANGED <<a, b, c, e>>)
  \\/ (e < 15 /\\ e' = e + 1 /\\ UNCHANGED <<a, b, c, d>>)
Inv == a + b + c + d + e <= 100
====
`,
      "utf8",
    );
    await fs.writeFile(
      path.join(tmpDir, ".agents", "skills", "verify-demo", "model", "Heavy.cfg"),
      `INIT Init
NEXT Next
INVARIANT Inv
`,
      "utf8",
    );

    // Disallowed files inside repo
    await fs.writeFile(path.join(tmpDir, "docs", "foo.tla"), "---- MODULE Foo ----\n====", "utf8");
    await fs.writeFile(
      path.join(tmpDir, "web", "public", "foo.tla"),
      "---- MODULE Pub ----\n====",
      "utf8",
    );
    await fs.writeFile(
      path.join(tmpDir, "api", "src", "plain.ts"),
      "export const a = 1;\n",
      "utf8",
    );
    await fs.writeFile(path.join(tmpDir, "api", "src", "package.json"), "{}\n", "utf8");
    await fs.writeFile(path.join(tmpDir, "api", "src", ".env"), "SECRET=1\n", "utf8");

    // Symlink escape fixtures (both symlink file and symlink directory)
    const outsideSecret = path.join(outsideDir, "secret.tla");
    await fs.writeFile(outsideSecret, "---- MODULE Secret ----\n====", "utf8");
    await fs.symlink(outsideSecret, path.join(tmpDir, "api", "src", "escape-file.tla"));
    await fs.symlink(outsideDir, path.join(tmpDir, "api", "src", "escape-dir"));
    await fs.symlink(
      path.join(tmpDir, "docs", "foo.tla"),
      path.join(tmpDir, "api", "src", "escape-docs.tla"),
    );

    const created = createFlowStudioApp({ repoRoot: tmpDir });
    app = created.app;
    disposeWorker = () => created.workerHost.dispose();
  });

  afterAll(async () => {
    if (disposeWorker) {
      await disposeWorker();
    }
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
    if (outsideDir) {
      await fs.rm(outsideDir, { recursive: true, force: true });
    }
  });

  it("reads and writes allowed model files across allowed directories and extensions", async () => {
    // Read .tla.ts, .machine.ts, .tla, .cfg, .view.mjs
    for (const allowedPath of [
      "api/src/counter/counter.tla.ts",
      "api/src/counter/counter.machine.ts",
      ".agents/skills/verify-demo/model/Demo.tla",
      ".agents/skills/verify-demo/model/Demo.cfg",
      ".agents/skills/verify-demo/model/Demo.view.mjs",
    ]) {
      const res = await app.request(`/api/files?path=${encodeURIComponent(allowedPath)}`);
      expect(res.status).toBe(200);
      const data = (await res.json()) as FileReadResponse;
      expect(data.path).toBe(allowedPath);
      expect(data.content.length).toBeGreaterThan(0);
      expect(typeof data.mtimeMs).toBe("number");
    }

    // Missing allowed file returns 404
    const missingRes = await app.request(
      `/api/files?path=${encodeURIComponent("web/src/features/notes/missing.tla.ts")}`,
    );
    expect(missingRes.status).toBe(404);
  });

  it("rejects (403) path traversal, disallowed extensions, disallowed directories, and symlink escapes", async () => {
    const forbiddenPaths = [
      "../secret.tla",
      "api/src/../../secret.tla",
      "/etc/passwd",
      "api/src/plain.ts",
      "api/src/package.json",
      "api/src/.env",
      "api/src/run.sh",
      "docs/foo.tla",
      "web/public/foo.tla",
      "api/src/escape-file.tla",
      "api/src/escape-dir/secret.tla",
      "api/src/escape-dir/new-file.tla.ts",
      "api/src/escape-docs.tla",
    ];

    for (const badPath of forbiddenPaths) {
      const getRes = await app.request(`/api/files?path=${encodeURIComponent(badPath)}`);
      expect(getRes.status, `GET should return 403 for ${badPath}`).toBe(403);

      const putRes = await app.request("/api/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: badPath, content: "malicious", create: true, force: true }),
      });
      expect(putRes.status, `PUT should return 403 for ${badPath}`).toBe(403);
    }
  });

  it("detects external disk modifications with 409 Conflict and allows force overwrite or fresh expectedMtimeMs", async () => {
    const relPath = "web/src/features/notes/conflict-demo.tla.ts";
    const initialContent = "let x = 0;\nexport const step = () => { x = 1; };\n";

    // Create new file via PUT create: true
    const createRes = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: relPath, content: initialContent, create: true }),
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as FileWriteResponse;

    // Creating onto an existing file without force returns 409
    const dupCreateRes = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: relPath, content: "// other", create: true }),
    });
    expect(dupCreateRes.status).toBe(409);

    // Simulate external disk modification with a distinct mtime
    const fullPath = path.join(tmpDir, relPath);
    const externalContent = "let x = 99;\nexport const step = () => { x = 100; };\n";
    await fs.writeFile(fullPath, externalContent, "utf8");
    const futureTime = new Date(Date.now() + 5000);
    await fs.utimes(fullPath, futureTime, futureTime);

    // Attempting to save with stale expectedMtimeMs returns 409 with diskContent & diskMtimeMs
    const staleRes = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: relPath,
        content: "let x = 2;\nexport const step = () => { x = 3; };\n",
        expectedMtimeMs: created.mtimeMs,
      }),
    });
    expect(staleRes.status).toBe(409);
    const conflict = (await staleRes.json()) as FileConflictResponse;
    expect(conflict.path).toBe(relPath);
    expect(conflict.diskContent).toBe(externalContent);
    expect(typeof conflict.diskMtimeMs).toBe("number");
    expect(conflict.diskMtimeMs).not.toBe(created.mtimeMs);

    // Saving with updated expectedMtimeMs succeeds
    const updatedContent = "let x = 2;\nexport const step = () => { x = 3; };\n";
    const freshSaveRes = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: relPath,
        content: updatedContent,
        expectedMtimeMs: conflict.diskMtimeMs,
      }),
    });
    expect(freshSaveRes.status).toBe(200);

    // Force overwrite succeeds even with stale expectedMtimeMs
    const forcedContent = "let x = 5;\nexport const step = () => { x = 6; };\n";
    const forceRes = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: relPath,
        content: forcedContent,
        expectedMtimeMs: 1,
        force: true,
      }),
    });
    expect(forceRes.status).toBe(200);
    expect(await fs.readFile(fullPath, "utf8")).toBe(forcedContent);
  });

  it("discovers newly saved scratch models created via PUT /api/files (create: true)", async () => {
    const newPath = "tools/flow-studio/models/saved-scratch.tla.ts";
    const scratchSource = `let stage = 0;
export const next = () => { if (stage < 2) stage += 1; };
export const Valid = () => stage <= 2;
`;
    const saveRes = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: newPath, content: scratchSource, create: true }),
    });
    expect(saveRes.status).toBe(200);

    const modelsRes = await app.request("/api/models");
    expect(modelsRes.status).toBe(200);
    const { models } = (await modelsRes.json()) as ModelsResponse;
    expect(models.some((m) => m.entryPath === newPath)).toBe(true);
  });

  it("checks multi-file in-memory overrides (.tla.ts + .machine.ts) without touching disk and returns Compiled TLA+", async () => {
    const entryPath = "api/src/counter/counter.tla.ts";
    const machinePath = "api/src/counter/counter.machine.ts";
    const diskEntryBefore = await fs.readFile(path.join(tmpDir, entryPath), "utf8");
    const diskMachineBefore = await fs.readFile(path.join(tmpDir, machinePath), "utf8");

    // Override counter.machine.ts to allow count up to 4 and counter.tla.ts to assert count <= 2 -> breaks Bounded!
    const editedMachine = `export interface CounterState {
  count: number;
}

export function stepCounter(s: CounterState): CounterState {
  if (s.count >= 4) {
    return s;
  }
  return { count: s.count + 1 };
}
`;
    const editedEntry = `import { stepCounter, type CounterState } from "./counter.machine.ts";

let state: CounterState = { count: 0 };

export const inc = () => {
  state = stepCounter(state);
};

export const Bounded = () => state.count <= 2;
`;

    const checkRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: entryPath,
        files: {
          [entryPath]: editedEntry,
          [machinePath]: editedMachine,
        },
      }),
    });
    expect(checkRes.status).toBe(200);
    const checked = (await checkRes.json()) as CheckResponse;

    expect(checked.snapshot.stats.distinctStates).toBe(5);
    const bounded = checked.snapshot.invariants.find((i) => i.name === "Bounded");
    expect(bounded?.outcome).toBe("broken");
    expect(checked.compiledTla).toContain("MODULE ProgramCode");

    // Disk files must remain untouched
    expect(await fs.readFile(path.join(tmpDir, entryPath), "utf8")).toBe(diskEntryBefore);
    expect(await fs.readFile(path.join(tmpDir, machinePath), "utf8")).toBe(diskMachineBefore);
  });

  it("returns structured compile diagnostics with line and column numbers on syntax errors", async () => {
    const badRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entryPath: "tools/flow-studio/models/syntax-err.tla.ts",
        sourceKind: "tla-ts",
        files: {
          "tools/flow-studio/models/syntax-err.tla.ts": "let x = 0;\nlet broken = ;\n",
        },
      }),
    });
    expect(badRes.status).toBe(200);
    const data = (await badRes.json()) as CheckResponse;
    expect(data.diagnostics.length).toBeGreaterThan(0);
    expect(data.diagnostics[0]?.severity).toBe("error");
    expect(data.diagnostics[0]?.line).toBe(2);
    expect(typeof data.diagnostics[0]?.column).toBe("number");
  });

  it("implements latest-edit-wins cancellation when a newer check arrives while an older check is running", async () => {
    const heavyModelId = ".agents/skills/verify-demo/model/Heavy.tla";
    const fastModelId = ".agents/skills/verify-demo/model/Demo.tla";

    // Start a large check with high state limit, then immediately supersede with a fast check
    const slowPromise = app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: heavyModelId,
        limits: { maxStates: 200_000, timeoutMs: 15_000 },
      }),
    });

    // Yield briefly so slow check is actively executing in the worker thread
    await new Promise((resolve) => setTimeout(resolve, 25));

    const fastPromise = app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: fastModelId,
      }),
    });

    const [slowRes, fastRes] = await Promise.all([slowPromise, fastPromise]);

    expect(slowRes.status).toBe(409);
    const slowBody = (await slowRes.json()) as CheckCancelledResponse;
    expect(slowBody.cancelled).toBe(true);

    expect(fastRes.status).toBe(200);
    const fastBody = (await fastRes.json()) as CheckResponse;
    expect(fastBody.snapshot.stats.distinctStates).toBe(4);
    expect(fastBody.snapshot.stats.truncated).toBe(false);
  });

  it("enforces both state_limit and timeout safety caps cleanly and flags truncated=true", async () => {
    const heavyModelId = ".agents/skills/verify-demo/model/Heavy.tla";

    // 1. State cap
    const stateCapRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: heavyModelId,
        limits: { maxStates: 25, timeoutMs: 10_000 },
      }),
    });
    expect(stateCapRes.status).toBe(200);
    const stateCapData = (await stateCapRes.json()) as CheckResponse;
    expect(stateCapData.snapshot.stats.truncated).toBe(true);
    expect(stateCapData.snapshot.stats.capReason).toBe("state_limit");
    expect(stateCapData.snapshot.stats.distinctStates).toBe(25);
    expect(stateCapData.snapshot.invariants.every((inv) => inv.outcome === "not_checked")).toBe(
      true,
    );
    expect(stateCapData.diagnostics.some((d) => d.message.includes("cap reached"))).toBe(true);

    // 2. Timeout cap
    const timeoutRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: heavyModelId,
        limits: { maxStates: 200_000, timeoutMs: 40 },
      }),
    });
    expect(timeoutRes.status).toBe(200);
    const timeoutData = (await timeoutRes.json()) as CheckResponse;
    expect(timeoutData.snapshot.stats.truncated).toBe(true);
    expect(timeoutData.snapshot.stats.capReason).toBe("timeout");
    expect(timeoutData.diagnostics.some((d) => d.message.includes("timed out"))).toBe(true);
  });

  it("blocks cross-origin requests, DNS-rebinding hosts, non-JSON simple POSTs, and disallowed check entryPaths", async () => {
    // 1. Cross-origin Origin header rejected with 403
    const crossOrigin = await app.request("/api/check", {
      method: "POST",
      headers: {
        Origin: "https://evil.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ modelId: ".agents/skills/verify-demo/model/Fast.tla" }),
    });
    expect(crossOrigin.status).toBe(403);

    // 2. Non-loopback Host header (DNS rebinding) rejected with 403
    const rebindHost = await app.request("/api/models", {
      headers: { Host: "evil.example:4310" },
    });
    expect(rebindHost.status).toBe(403);

    // 3. CORS simple-request Content-Type: text/plain rejected with 415 on POST /api/check & PUT /api/files
    const textPlainCheck = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({
        entryPath: ".agents/skills/verify-demo/model/Fast.tla",
        viewSource: "export const state = () => 'pwn';",
      }),
    });
    expect(textPlainCheck.status).toBe(415);

    const textPlainPut = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ path: "web/src/a.tla.ts", content: "" }),
    });
    expect(textPlainPut.status).toBe(415);

    // 4. resolveCheckJob enforces file allowlist on disk reads (cannot read api/.env)
    await fs.writeFile(path.join(tmpDir, "api/.env"), "SECRET=123\n", "utf8");
    const envRead = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entryPath: "api/.env" }),
    });
    expect(envRead.status).toBe(403);

    // 5. Sec-Fetch-Site: cross-site rejected with 403 and hardening headers present
    const crossSiteGet = await app.request("/api/models", {
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    expect(crossSiteGet.status).toBe(403);
    expect(crossSiteGet.headers.get("x-content-type-options")).toBe("nosniff");
    expect(crossSiteGet.headers.get("x-frame-options")).toBe("DENY");

    // 6. Malformed limits (NaN/unbounded) and truthy string force return 400
    const badLimits = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: ".agents/skills/verify-demo/model/Fast.tla",
        limits: { maxStates: "NaN" },
      }),
    });
    expect(badLimits.status).toBe(400);

    const badForce = await app.request("/api/files", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: "api/src/counter/counter.tla.ts",
        content: "// nope",
        force: "false",
      }),
    });
    expect(badForce.status).toBe(400);

    // 7. Dangling symlink inside allowed dir returns 403 (not 404 or 200)
    await fs.symlink(
      path.join(outsideDir, "nonexistent.tla"),
      path.join(tmpDir, "api", "src", "dangling.tla"),
    );
    const danglingRead = await app.request("/api/files?path=api/src/dangling.tla");
    expect(danglingRead.status).toBe(403);

    // 8. viewSource cannot import node:fs (sandboxed in node:vm)
    const maliciousViewRes = await app.request("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modelId: ".agents/skills/verify-demo/model/Demo.tla",
        viewSource: `import fs from "node:fs"; export const title = fs.readFileSync("/etc/hosts", "utf8"); export const state = () => "s";`,
      }),
    });
    expect(maliciousViewRes.status).toBe(200);
    const maliciousViewBody = (await maliciousViewRes.json()) as CheckResponse;
    expect(
      maliciousViewBody.diagnostics.some(
        (d) => d.severity === "error" && d.message.includes("without import/require"),
      ),
    ).toBe(true);
  });
});

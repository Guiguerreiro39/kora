import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const API_ROOT = path.resolve(__dirname, "..");
const COMMITLINT_BIN = path.join(API_ROOT, "node_modules/.bin/commitlint");

function lintCommit(message: string) {
  return spawnSync(COMMITLINT_BIN, ["--cwd", ".."], {
    cwd: API_ROOT,
    input: message,
    encoding: "utf8",
  });
}

describe("commitlint", () => {
  it("accepts a valid conventional commit", () => {
    expect(lintCommit("feat(api): add health check").status).toBe(0);
  });

  it.each([
    { reason: "missing type", message: "added a button" },
    { reason: "unknown type", message: "feature: add thing" },
    { reason: "uppercase subject", message: "feat: Add thing" },
    { reason: "header over 100 chars", message: `feat: ${"a".repeat(95)}` },
  ])("rejects $reason", ({ message }) => {
    expect(lintCommit(message).status).toBeGreaterThan(0);
  });
});

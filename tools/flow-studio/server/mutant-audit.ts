import type {
  MutantAuditResult,
  MutantKillRecord,
  MutantKind,
  SurvivingInvariantWarning,
} from "../shared/simulation.ts";
import type { StoredJobContext } from "./state-store.ts";
import type { WorkerHost } from "./worker-host.ts";

export interface MutantCandidate {
  mutantId: string;
  description: string;
  mutationKind: MutantKind;
  target: string;
  mutatedSource: string;
}

export interface RunMutantAuditOptions {
  modelId: string;
  title: string;
  jobContext: StoredJobContext;
  declaredInvariants: string[];
  workerHost: WorkerHost;
  maxMutants?: number;
  maxStates?: number;
  timeoutMs?: number;
}

const DEFAULT_MAX_MUTANTS = 5;
const DEFAULT_MAX_STATES = 10_000;
const DEFAULT_TIMEOUT_MS = 8_000;

const TLA_SKIP_DEFS = new Set([
  "Init",
  "Next",
  "Spec",
  "TypeOK",
  "Vars",
  "vars",
  "Quiescent",
  "Done",
]);

function replaceLine(source: string, lineIndex: number, nextLine: string): string {
  const lines = source.split("\n");
  lines[lineIndex] = nextLine;
  return lines.join("\n");
}

function generateTlaMutants(source: string, declaredInvariants: Set<string>): MutantCandidate[] {
  const lines = source.split("\n");
  const candidates: MutantCandidate[] = [];
  let seq = 1;

  let currentDef: string | null = null;
  let inInvariantsSection = false;
  const usedTargets = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^\(\*\s*[-=*]*\s*INVARIANTS?\b/i.test(trimmed)) {
      inInvariantsSection = true;
      continue;
    }
    if (inInvariantsSection || /^={4,}/.test(trimmed)) {
      break;
    }

    const defMatch = /^([A-Za-z_][A-Za-z0-9_]*(?:\([^)]*\))?)\s*==/.exec(line);
    if (defMatch) {
      currentDef = defMatch[1].replace(/\(.*\)$/, "");
      continue;
    }
    if (trimmed.length === 0) {
      currentDef = null;
      continue;
    }
    if (!currentDef || TLA_SKIP_DEFS.has(currentDef) || declaredInvariants.has(currentDef)) {
      continue;
    }
    // Skip comments and lines inside IF/THEN/ELSE headers or UNCHANGED lists
    if (trimmed.startsWith("\\*") || trimmed.startsWith("(*") || trimmed.startsWith("*")) {
      continue;
    }
    // Skip lines that are primed assignments when looking for guard conjuncts
    const isConjunctGuard =
      /^\/\s*\\/.test(trimmed) &&
      !trimmed.includes("'") &&
      !trimmed.includes("LET ") &&
      !trimmed.includes("IF ") &&
      !trimmed.includes("UNCHANGED");

    if (!isConjunctGuard) {
      continue;
    }

    const indent = line.slice(0, line.indexOf("/\\"));

    // Kind 1: replace a comparison guard with TRUE (drop guard)
    if (
      !usedTargets.has(`true:${currentDef}`) &&
      (trimmed.includes("=") || trimmed.startsWith("/\\ ~"))
    ) {
      usedTargets.add(`true:${currentDef}`);
      candidates.push({
        mutantId: `m-${seq++}`,
        description: `Replace guard "${trimmed.slice(3).trim()}" with TRUE in ${currentDef}`,
        mutationKind: "replace_guard_true",
        target: `${currentDef}:${i + 1}`,
        mutatedSource: replaceLine(source, i, `${indent}/\\ TRUE`),
      });
      continue;
    }

    // Kind 2: flip equality / inequality guard
    if (!usedTargets.has(`flip:${currentDef}`)) {
      if (trimmed.includes("/=")) {
        usedTargets.add(`flip:${currentDef}`);
        candidates.push({
          mutantId: `m-${seq++}`,
          description: `Flip "/=" to "=" in guard "${trimmed.slice(3).trim()}" (${currentDef})`,
          mutationKind: "flip_guard",
          target: `${currentDef}:${i + 1}`,
          mutatedSource: replaceLine(source, i, line.replace("/=", "=")),
        });
        continue;
      }
      if (/(?<![=!<>])=(?![=>])/.test(trimmed)) {
        usedTargets.add(`flip:${currentDef}`);
        candidates.push({
          mutantId: `m-${seq++}`,
          description: `Flip "=" to "/=" in guard "${trimmed.slice(3).trim()}" (${currentDef})`,
          mutationKind: "flip_guard",
          target: `${currentDef}:${i + 1}`,
          mutatedSource: replaceLine(source, i, line.replace(/(?<![=!<>])=(?![=>])/, "/=")),
        });
      }
    }
  }

  // Fallback pass: weaken a primed boolean/numeric assignment in an action
  currentDef = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (/^\(\*\s*[-=*]*\s*INVARIANTS?\b/i.test(trimmed)) {
      break;
    }
    const defMatch = /^([A-Za-z_][A-Za-z0-9_]*(?:\([^)]*\))?)\s*==/.exec(line);
    if (defMatch) {
      currentDef = defMatch[1].replace(/\(.*\)$/, "");
      continue;
    }
    if (!currentDef || TLA_SKIP_DEFS.has(currentDef) || declaredInvariants.has(currentDef)) {
      continue;
    }
    const assignMatch = /^(\s*\/\\\s+)([A-Za-z_][A-Za-z0-9_]*)'\s*=\s*(TRUE|FALSE)\s*$/.exec(line);
    if (assignMatch && !usedTargets.has(`assign:${currentDef}`)) {
      usedTargets.add(`assign:${currentDef}`);
      const flipped = assignMatch[3] === "TRUE" ? "FALSE" : "TRUE";
      candidates.push({
        mutantId: `m-${seq++}`,
        description: `Flip assignment ${assignMatch[2]}' = ${assignMatch[3]} -> ${flipped} in ${currentDef}`,
        mutationKind: "weaken_assignment",
        target: `${currentDef}:${i + 1}`,
        mutatedSource: replaceLine(source, i, `${assignMatch[1]}${assignMatch[2]}' = ${flipped}`),
      });
    }
  }

  // Interleave by mutationKind so the top 5 cover diverse defect classes
  const byKind = new Map<MutantKind, MutantCandidate[]>();
  for (const c of candidates) {
    const list = byKind.get(c.mutationKind);
    if (list) list.push(c);
    else byKind.set(c.mutationKind, [c]);
  }
  const interleaved: MutantCandidate[] = [];
  const queues = [...byKind.values()];
  let added = true;
  while (added) {
    added = false;
    for (const q of queues) {
      const next = q.shift();
      if (next) {
        interleaved.push(next);
        added = true;
      }
    }
  }
  return interleaved;
}

function generateTsMutants(source: string, declaredInvariants: Set<string>): MutantCandidate[] {
  const lines = source.split("\n");
  const candidates: MutantCandidate[] = [];
  let seq = 1;
  const nonImportSource = lines
    .filter((l) => !/^\s*(?:import|export\s+.*from)\b/.test(l))
    .join("\n");
  const fileStringLiterals = [...nonImportSource.matchAll(/"([A-Za-z_][A-Za-z0-9_]*)"/g)].map(
    (m) => m[1],
  );

  let currentFn: string | null = null;
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    const fnMatch = /^export\s+function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(trimmed);
    if (fnMatch) {
      currentFn = fnMatch[1];
      braceDepth = 0;
    }

    if (currentFn !== null) {
      for (const ch of line) {
        if (ch === "{") braceDepth += 1;
        else if (ch === "}") braceDepth -= 1;
      }
    }

    if (!currentFn || currentFn === "Init" || declaredInvariants.has(currentFn)) {
      if (currentFn && braceDepth <= 0 && trimmed.endsWith("}")) {
        currentFn = null;
      }
      continue;
    }

    // Mutation 1: disable leading early-return guard (`if (...) return;`)
    const earlyReturnMatch = /^(\s*)if\s*\((.+)\)\s*return;\s*$/.exec(line);
    if (earlyReturnMatch) {
      candidates.push({
        mutantId: `m-${seq++}`,
        description: `Disable guard \`if (${earlyReturnMatch[2]}) return;\` in ${currentFn}`,
        mutationKind: "disable_early_return",
        target: `${currentFn}:${i + 1}`,
        mutatedSource: replaceLine(source, i, `${earlyReturnMatch[1]}// MUTANT: disabled guard`),
      });
    }

    // Mutation 2: drop a guard in `if (cond) var = val;` -> `var = val;`
    const singleIfAssignMatch = /^(\s*)if\s*\((.+)\)\s+([A-Za-z_$][\w$]*\s*=\s*.+;\s*)$/.exec(line);
    if (singleIfAssignMatch) {
      candidates.push({
        mutantId: `m-${seq++}`,
        description: `Drop guard \`if (${singleIfAssignMatch[2]})\` in ${currentFn}`,
        mutationKind: "drop_guard",
        target: `${currentFn}:${i + 1}`,
        mutatedSource: replaceLine(source, i, `${singleIfAssignMatch[1]}${singleIfAssignMatch[3]}`),
      });
    }

    // Mutation 3: flip boolean assignment (`flag = true/false` or ternary string literal)
    const boolAssignMatch = /^(\s*[A-Za-z_$][\w$]*\s*=\s*)(true|false)(;\s*)$/.exec(line);
    if (boolAssignMatch) {
      const flipped = boolAssignMatch[2] === "true" ? "false" : "true";
      candidates.push({
        mutantId: `m-${seq++}`,
        description: `Flip boolean assignment ${boolAssignMatch[2]} -> ${flipped} in ${currentFn}`,
        mutationKind: "weaken_assignment",
        target: `${currentFn}:${i + 1}`,
        mutatedSource: replaceLine(
          source,
          i,
          `${boolAssignMatch[1]}${flipped}${boolAssignMatch[3]}`,
        ),
      });
    }

    // Mutation 4: flip literal string in `var = "foo"` when another non-import string exists in file
    const strAssignMatch = /^(\s*[A-Za-z_$][\w$]*\s*=\s*)("([^"]+)")(;\s*)$/.exec(line);
    if (strAssignMatch && !line.includes("===")) {
      const currentLit = strAssignMatch[3];
      const altLit = fileStringLiterals.find((lit) => lit !== currentLit);
      if (altLit) {
        candidates.push({
          mutantId: `m-${seq++}`,
          description: `Flip literal "${currentLit}" -> "${altLit}" in ${currentFn}`,
          mutationKind: "flip_literal",
          target: `${currentFn}:${i + 1}`,
          mutatedSource: replaceLine(
            source,
            i,
            `${strAssignMatch[1]}"${altLit}"${strAssignMatch[4]}`,
          ),
        });
      }
    }

    if (braceDepth <= 0 && trimmed.endsWith("}")) {
      currentFn = null;
    }
  }

  return candidates;
}

export function generateMutants(
  sourceKind: "tla" | "tla-ts",
  entrySource: string,
  declaredInvariants: string[],
  maxMutants = DEFAULT_MAX_MUTANTS,
): MutantCandidate[] {
  const invSet = new Set(declaredInvariants);
  const all =
    sourceKind === "tla"
      ? generateTlaMutants(entrySource, invSet)
      : generateTsMutants(entrySource, invSet);
  return all.slice(0, Math.max(0, maxMutants));
}

export async function runMutantAudit(options: RunMutantAuditOptions): Promise<MutantAuditResult> {
  const startedAt = performance.now();
  const maxMutants = options.maxMutants ?? DEFAULT_MAX_MUTANTS;
  const maxStates = options.maxStates ?? DEFAULT_MAX_STATES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const candidates = generateMutants(
    options.jobContext.sourceKind,
    options.jobContext.entrySource,
    options.declaredInvariants,
    maxMutants,
  );

  const mutants: MutantKillRecord[] = [];
  const killerInvariants = new Set<string>();
  let boundedIncomplete = false;

  for (const candidate of candidates) {
    try {
      const result = await options.workerHost.runCheck(
        {
          modelId: `${options.modelId}::${candidate.mutantId}`,
          title: `${options.title} (${candidate.mutantId})`,
          sourceKind: options.jobContext.sourceKind,
          entryPath: options.jobContext.entryPath,
          entrySource: candidate.mutatedSource,
          configSource: options.jobContext.configSource,
          extraFiles: options.jobContext.extraFiles,
          viewSource: null,
          limits: { maxStates, timeoutMs },
        },
        { cancelPrevious: false },
      );

      if (result.snapshot.stats.truncated) {
        boundedIncomplete = true;
      }

      const killedByInvariants = result.snapshot.invariants
        .filter((inv) => inv.outcome === "broken")
        .map((inv) => inv.name);

      for (const invName of killedByInvariants) {
        killerInvariants.add(invName);
      }

      const errorDiag = result.diagnostics.find((d) => d.severity === "error");
      if (killedByInvariants.length > 0) {
        mutants.push({
          mutantId: candidate.mutantId,
          description: candidate.description,
          mutationKind: candidate.mutationKind,
          target: candidate.target,
          status: "killed",
          killedByInvariants,
        });
      } else if (errorDiag) {
        mutants.push({
          mutantId: candidate.mutantId,
          description: candidate.description,
          mutationKind: candidate.mutationKind,
          target: candidate.target,
          status: "error",
          killedByInvariants: [],
          error: errorDiag.message,
        });
      } else if (result.snapshot.stats.truncated) {
        mutants.push({
          mutantId: candidate.mutantId,
          description: candidate.description,
          mutationKind: candidate.mutationKind,
          target: candidate.target,
          status: "error",
          killedByInvariants: [],
          error: "Mutant check truncated or timed out before proving survival.",
        });
      } else {
        mutants.push({
          mutantId: candidate.mutantId,
          description: candidate.description,
          mutationKind: candidate.mutationKind,
          target: candidate.target,
          status: "survived",
          killedByInvariants: [],
        });
      }
    } catch (err) {
      mutants.push({
        mutantId: candidate.mutantId,
        description: candidate.description,
        mutationKind: candidate.mutationKind,
        target: candidate.target,
        status: "error",
        killedByInvariants: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const killedCount = mutants.filter((m) => m.status === "killed").length;
  const survivedCount = mutants.filter((m) => m.status === "survived").length;
  const errorCount = mutants.filter((m) => m.status === "error").length;

  const survivingInvariants: SurvivingInvariantWarning[] =
    survivedCount > 0 || !boundedIncomplete
      ? options.declaredInvariants
          .filter((name) => !killerInvariants.has(name))
          .map((name) => ({
            name,
            warning: "Survived all relevant mutations; verify it is not tautological or redundant.",
          }))
      : [];

  return {
    modelId: options.modelId,
    mutants,
    killedCount,
    survivedCount,
    errorCount,
    survivingInvariants,
    boundedIncomplete,
    durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
  };
}

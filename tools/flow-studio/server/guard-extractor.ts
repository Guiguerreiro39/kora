import vm from "node:vm";
import { parseConfig, parseModule } from "tla";
import ts from "typescript";
import type {
  DisabledActionExplanation,
  DisabledActionGuard,
  ModelSourceKind,
} from "../shared/snapshot.ts";

export interface ExtractedGuardSpec {
  expression: string;
  variables: string[];
  params: string[];
}

export interface ExtractedActionGuards {
  action: string;
  params: string[];
  guards: ExtractedGuardSpec[];
}

export interface ExtractedModelGuards {
  actions: ExtractedActionGuards[];
  constants: Record<string, unknown>;
}

export interface ExplainDisabledOptions {
  sourceKind: ModelSourceKind;
  entryPath: string;
  entrySource: string;
  configSource?: string;
  viewSource?: string | null;
  vars: Record<string, unknown>;
  enabledActions: ReadonlySet<string>;
}

const VIEW_EVAL_TIMEOUT_MS = 500;
const MAX_CACHE_ENTRIES = 32;
const PROHIBITED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

type TlaAstNode = Record<string, unknown>;

const modelGuardsCache = new Map<string, ExtractedModelGuards>();

function cacheGet<K, V>(map: Map<K, V>, key: K): V | undefined {
  const existing = map.get(key);
  if (existing === undefined) {
    return undefined;
  }
  map.delete(key);
  map.set(key, existing);
  return existing;
}

function cacheSet<K, V>(map: Map<K, V>, key: K, value: V): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    map.delete(oldest);
  }
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/*  TLA+ Guard Extraction                                                     */
/* -------------------------------------------------------------------------- */

interface TlaPosition {
  line: number;
  column: number;
}

interface TlaRange {
  start: TlaPosition;
  end: TlaPosition;
}

function isTlaNode(value: unknown): value is TlaAstNode {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getTlaRange(node: TlaAstNode): TlaRange | undefined {
  const loc = node.location;
  if (!isTlaNode(loc)) {
    return undefined;
  }
  const range = loc.range;
  if (!isTlaNode(range)) {
    return undefined;
  }
  const start = range.start;
  const end = range.end;
  if (
    isTlaNode(start) &&
    isTlaNode(end) &&
    typeof start.line === "number" &&
    typeof start.column === "number" &&
    typeof end.line === "number" &&
    typeof end.column === "number"
  ) {
    return {
      start: { line: start.line, column: start.column },
      end: { line: end.line, column: end.column },
    };
  }
  return undefined;
}

function sliceTlaSource(lines: string[], range: TlaRange): string {
  const startLineIdx = Math.max(0, range.start.line - 1);
  const endLineIdx = Math.min(lines.length - 1, range.end.line - 1);
  if (startLineIdx > endLineIdx) {
    return "";
  }
  if (startLineIdx === endLineIdx) {
    return (lines[startLineIdx] ?? "").slice(Math.max(0, range.start.column - 1), range.end.column);
  }
  const parts: string[] = [(lines[startLineIdx] ?? "").slice(Math.max(0, range.start.column - 1))];
  for (let i = startLineIdx + 1; i < endLineIdx; i += 1) {
    parts.push(lines[i] ?? "");
  }
  parts.push((lines[endLineIdx] ?? "").slice(0, range.end.column));
  return parts.join("\n").trim();
}

function normalizeWhitespace(expr: string): string {
  return expr.replace(/\s+/g, " ").trim();
}

function parseConstantValue(node: unknown): unknown {
  if (!isTlaNode(node)) {
    return undefined;
  }
  if (node.kind === "Number" && typeof node.value === "number") {
    return node.value;
  }
  if (node.kind === "String" && typeof node.value === "string") {
    return node.value;
  }
  if (node.kind === "Boolean" && typeof node.value === "boolean") {
    return node.value;
  }
  if (node.kind === "Identifier" && typeof node.name === "string") {
    if (node.name === "TRUE") {
      return true;
    }
    if (node.name === "FALSE") {
      return false;
    }
  }
  return undefined;
}

function resolveNextOperatorName(
  defs: Map<string, TlaAstNode>,
  configSource?: string,
): { nextName: string; constants: Record<string, unknown> } {
  const constants: Record<string, unknown> = Object.create(null);
  let nextName = "Next";

  if (typeof configSource === "string" && configSource.trim().length > 0) {
    try {
      const cfg = parseConfig(configSource) as unknown as {
        next?: string;
        specification?: string;
        constants?: Array<{ name?: string; value?: unknown }>;
      };
      if (Array.isArray(cfg.constants)) {
        for (const c of cfg.constants) {
          if (typeof c.name === "string" && !PROHIBITED_KEYS.has(c.name)) {
            const val = parseConstantValue(c.value);
            if (val !== undefined) {
              constants[c.name] = val;
            }
          }
        }
      }
      if (typeof cfg.next === "string" && cfg.next.length > 0) {
        nextName = cfg.next;
      } else if (typeof cfg.specification === "string" && cfg.specification.length > 0) {
        const specDef = defs.get(cfg.specification);
        const foundNext = specDef ? findBoxActionName(specDef.body) : undefined;
        if (foundNext) {
          nextName = foundNext;
        }
      }
    } catch {
      // Fallback to default "Next"
    }
  }

  if (!defs.has(nextName) && defs.has("Spec")) {
    const specDef = defs.get("Spec");
    const foundNext = specDef ? findBoxActionName(specDef.body) : undefined;
    if (foundNext) {
      nextName = foundNext;
    }
  }

  return { nextName, constants };
}

function findBoxActionName(node: unknown): string | undefined {
  if (!isTlaNode(node)) {
    return undefined;
  }
  if (node.kind === "BoxAction" && isTlaNode(node.action)) {
    if (node.action.kind === "Identifier" && typeof node.action.name === "string") {
      return node.action.name;
    }
    if (node.action.kind === "Apply" && typeof node.action.operator === "string") {
      return node.action.operator;
    }
  }
  for (const [key, val] of Object.entries(node)) {
    if (key === "location" || key === "head") {
      continue;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        const found = findBoxActionName(item);
        if (found) {
          return found;
        }
      }
    } else if (isTlaNode(val)) {
      const found = findBoxActionName(val);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

function collectNextActionNames(
  node: unknown,
  defs: Map<string, TlaAstNode>,
  out: Set<string>,
): void {
  if (!isTlaNode(node)) {
    return;
  }
  const kind = node.kind;
  if (kind === "Or" && Array.isArray(node.operands)) {
    for (const op of node.operands) {
      collectNextActionNames(op, defs, out);
    }
    return;
  }
  if ((kind === "Exists" || kind === "Forall" || kind === "Let") && node.body !== undefined) {
    collectNextActionNames(node.body, defs, out);
    return;
  }
  if (kind === "Identifier" && typeof node.name === "string") {
    if (defs.has(node.name)) {
      out.add(node.name);
    }
    return;
  }
  if (kind === "Apply" && typeof node.operator === "string") {
    if (defs.has(node.operator)) {
      out.add(node.operator);
    }
  }
}

function containsPrimeOrUnchanged(
  node: unknown,
  defs: Map<string, TlaAstNode>,
  visited: Set<string>,
): boolean {
  if (!isTlaNode(node)) {
    return false;
  }
  const kind = node.kind;
  if (kind === "Prime" || kind === "Unchanged") {
    return true;
  }
  if (kind === "Identifier" && typeof node.name === "string" && !visited.has(node.name)) {
    const refDef = defs.get(node.name);
    if (refDef) {
      const nextVisited = new Set(visited);
      nextVisited.add(node.name);
      if (containsPrimeOrUnchanged(refDef.body, defs, nextVisited)) {
        return true;
      }
    }
  }
  for (const [key, val] of Object.entries(node)) {
    if (key === "location" || key === "head") {
      continue;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        if (containsPrimeOrUnchanged(item, defs, visited)) {
          return true;
        }
      }
    } else if (isTlaNode(val)) {
      if (containsPrimeOrUnchanged(val, defs, visited)) {
        return true;
      }
    }
  }
  return false;
}

function collectTlaBoundNames(node: unknown, bound: Set<string>): void {
  if (!isTlaNode(node) || !Array.isArray(node.bounds)) {
    return;
  }
  for (const b of node.bounds) {
    if (isTlaNode(b) && isTlaNode(b.pattern)) {
      if (b.pattern.kind === "Name" && typeof b.pattern.name === "string") {
        bound.add(b.pattern.name);
      } else if (Array.isArray(b.pattern.names)) {
        for (const n of b.pattern.names) {
          if (isTlaNode(n) && typeof n.name === "string") {
            bound.add(n.name);
          }
        }
      }
    }
  }
}

function collectTlaVariables(
  node: unknown,
  declaredVars: ReadonlySet<string>,
  boundNames: ReadonlySet<string>,
  out: Set<string>,
): void {
  if (!isTlaNode(node)) {
    return;
  }
  const kind = node.kind;
  let localBound = boundNames;

  if (kind === "Exists" || kind === "Forall" || kind === "SetFilter" || kind === "SetMap") {
    const nextBound = new Set(boundNames);
    collectTlaBoundNames(node, nextBound);
    localBound = nextBound;
  }

  if (kind === "Identifier" && typeof node.name === "string") {
    if (declaredVars.has(node.name) && !localBound.has(node.name)) {
      out.add(node.name);
    }
    return;
  }

  for (const [key, val] of Object.entries(node)) {
    if (key === "location" || key === "head") {
      continue;
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        collectTlaVariables(item, declaredVars, localBound, out);
      }
    } else if (isTlaNode(val)) {
      collectTlaVariables(val, declaredVars, localBound, out);
    }
  }
}

function extractTlaConjuncts(
  node: unknown,
  defs: Map<string, TlaAstNode>,
  out: TlaAstNode[],
  visited: Set<string>,
  depth = 0,
): void {
  if (!isTlaNode(node)) {
    return;
  }
  if (node.kind === "And" && Array.isArray(node.operands)) {
    for (const op of node.operands) {
      extractTlaConjuncts(op, defs, out, visited, depth);
    }
    return;
  }
  if (containsPrimeOrUnchanged(node, defs, visited)) {
    return;
  }
  // Inline zero-arg pure guard helper operators (e.g. `Quiescent` in `Done`) up to depth 2
  if (
    depth < 2 &&
    node.kind === "Identifier" &&
    typeof node.name === "string" &&
    !visited.has(node.name)
  ) {
    const helper = defs.get(node.name);
    const params = Array.isArray(helper?.params) ? helper.params : [];
    if (helper && params.length === 0 && isTlaNode(helper.body)) {
      const nextVisited = new Set(visited);
      nextVisited.add(node.name);
      if (helper.body.kind === "And") {
        extractTlaConjuncts(helper.body, defs, out, nextVisited, depth + 1);
        return;
      }
    }
  }
  out.push(node);
}

function extractTlaModelGuards(source: string, configSource?: string): ExtractedModelGuards {
  const empty: ExtractedModelGuards = { actions: [], constants: Object.create(null) };
  try {
    const mod = parseModule(source) as unknown as {
      variables?: Array<{ name?: string }>;
      definitions?: TlaAstNode[];
    };
    const lines = source.split(/\r?\n/);
    const declaredVars = new Set<string>();
    for (const v of mod.variables ?? []) {
      if (typeof v?.name === "string") {
        declaredVars.add(v.name);
      }
    }

    const defs = new Map<string, TlaAstNode>();
    for (const def of mod.definitions ?? []) {
      if (def.kind === "Operator" && typeof def.name === "string") {
        defs.set(def.name, def);
      }
    }

    const { nextName, constants } = resolveNextOperatorName(defs, configSource);
    const nextDef = defs.get(nextName);
    if (!nextDef) {
      return { actions: [], constants };
    }

    const actionNames = new Set<string>();
    collectNextActionNames(nextDef.body, defs, actionNames);

    const actions: ExtractedActionGuards[] = [];
    for (const actionName of [...actionNames].sort(compareStrings)) {
      const def = defs.get(actionName);
      if (!def) {
        continue;
      }
      const rawParams = Array.isArray(def.params) ? def.params : [];
      const params: string[] = [];
      for (const p of rawParams) {
        if (isTlaNode(p) && typeof p.name === "string") {
          params.push(p.name);
        }
      }
      const paramSet = new Set(params);
      const conjunctNodes: TlaAstNode[] = [];
      extractTlaConjuncts(def.body, defs, conjunctNodes, new Set([actionName]), 0);

      const guards: ExtractedGuardSpec[] = [];
      for (const cNode of conjunctNodes) {
        const range = getTlaRange(cNode);
        const expression = range ? normalizeWhitespace(sliceTlaSource(lines, range)) : "";
        if (!expression) {
          continue;
        }
        const varsUsed = new Set<string>();
        collectTlaVariables(cNode, declaredVars, paramSet, varsUsed);
        // Also collect vars inside any referenced zero-arg helper operator (when not inlined)
        if (cNode.kind === "Identifier" && typeof cNode.name === "string") {
          const helper = defs.get(cNode.name);
          if (helper && isTlaNode(helper.body)) {
            collectTlaVariables(helper.body, declaredVars, paramSet, varsUsed);
          }
        }
        guards.push({
          expression,
          variables: [...varsUsed].sort(compareStrings),
          params,
        });
      }

      actions.push({
        action: actionName,
        params,
        guards,
      });
    }

    return { actions, constants };
  } catch {
    return empty;
  }
}

/* -------------------------------------------------------------------------- */
/*  TypeScript (.tla.ts) Guard Extraction                                     */
/* -------------------------------------------------------------------------- */

function hasExportModifier(node: ts.Node): boolean {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function isBooleanReturnType(typeNode: ts.TypeNode | undefined): boolean {
  return typeNode !== undefined && typeNode.kind === ts.SyntaxKind.BooleanKeyword;
}

function isAssignmentOperatorKind(kind: ts.SyntaxKind): boolean {
  return (
    kind === ts.SyntaxKind.EqualsToken ||
    kind === ts.SyntaxKind.PlusEqualsToken ||
    kind === ts.SyntaxKind.MinusEqualsToken ||
    kind === ts.SyntaxKind.AsteriskEqualsToken ||
    kind === ts.SyntaxKind.SlashEqualsToken ||
    kind === ts.SyntaxKind.PercentEqualsToken ||
    kind === ts.SyntaxKind.AmpersandEqualsToken ||
    kind === ts.SyntaxKind.BarEqualsToken ||
    kind === ts.SyntaxKind.CaretEqualsToken ||
    kind === ts.SyntaxKind.QuestionQuestionEqualsToken
  );
}

function bodyContainsAssignment(body: ts.Node): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) {
      return;
    }
    if (ts.isBinaryExpression(node) && isAssignmentOperatorKind(node.operatorToken.kind)) {
      found = true;
      return;
    }
    if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return found;
}

function isBareReturnStatement(stmt: ts.Statement): boolean {
  if (ts.isReturnStatement(stmt)) {
    return stmt.expression === undefined;
  }
  if (ts.isBlock(stmt) && stmt.statements.length === 1) {
    const only = stmt.statements[0];
    return only !== undefined && ts.isReturnStatement(only) && only.expression === undefined;
  }
  return false;
}

function unwrapParens(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

function negateTsExpression(expr: ts.Expression, sourceFile: ts.SourceFile): string[] {
  const unwrapped = unwrapParens(expr);

  // Split negated disjunction: `if (a || b) return;` => enabling guards `!a`, `!b`
  if (
    ts.isBinaryExpression(unwrapped) &&
    unwrapped.operatorToken.kind === ts.SyntaxKind.BarBarToken
  ) {
    return [
      ...negateTsExpression(unwrapped.left, sourceFile),
      ...negateTsExpression(unwrapped.right, sourceFile),
    ];
  }

  // Simplify `!x` => `x`
  if (
    ts.isPrefixUnaryExpression(unwrapped) &&
    unwrapped.operator === ts.SyntaxKind.ExclamationToken
  ) {
    const inner = normalizeWhitespace(unwrapParens(unwrapped.operand).getText(sourceFile));
    return inner ? [inner] : [];
  }

  // Flip simple equality comparisons for readability
  if (ts.isBinaryExpression(unwrapped)) {
    const leftText = normalizeWhitespace(unwrapped.left.getText(sourceFile));
    const rightText = normalizeWhitespace(unwrapped.right.getText(sourceFile));
    switch (unwrapped.operatorToken.kind) {
      case ts.SyntaxKind.EqualsEqualsEqualsToken:
        return [`${leftText} !== ${rightText}`];
      case ts.SyntaxKind.ExclamationEqualsEqualsToken:
        return [`${leftText} === ${rightText}`];
      case ts.SyntaxKind.EqualsEqualsToken:
        return [`${leftText} != ${rightText}`];
      case ts.SyntaxKind.ExclamationEqualsToken:
        return [`${leftText} == ${rightText}`];
      default:
        break;
    }
  }

  const text = normalizeWhitespace(unwrapped.getText(sourceFile));
  if (!text) {
    return [];
  }
  if (ts.isIdentifier(unwrapped) || ts.isPropertyAccessExpression(unwrapped)) {
    return [`!(${text})`];
  }
  return [`!(${text})`];
}

function collectTsIdentifiers(
  node: ts.Node,
  knownVars: ReadonlySet<string>,
  out: Set<string>,
): void {
  if (ts.isIdentifier(node)) {
    const name = node.text;
    if (knownVars.has(name)) {
      out.add(name);
    }
    return;
  }
  if (ts.isPropertyAccessExpression(node)) {
    collectTsIdentifiers(node.expression, knownVars, out);
    return;
  }
  ts.forEachChild(node, (child) => {
    collectTsIdentifiers(child, knownVars, out);
  });
}

function collectTsGuardSpecs(
  expr: ts.Expression,
  sourceFile: ts.SourceFile,
  knownVars: ReadonlySet<string>,
  params: string[],
): ExtractedGuardSpec[] {
  const unwrapped = unwrapParens(expr);
  if (
    ts.isBinaryExpression(unwrapped) &&
    unwrapped.operatorToken.kind === ts.SyntaxKind.BarBarToken
  ) {
    return [
      ...collectTsGuardSpecs(unwrapped.left, sourceFile, knownVars, params),
      ...collectTsGuardSpecs(unwrapped.right, sourceFile, knownVars, params),
    ];
  }
  const expressions = negateTsExpression(unwrapped, sourceFile);
  const varsUsed = new Set<string>();
  collectTsIdentifiers(unwrapped, knownVars, varsUsed);
  const variables = [...varsUsed].sort(compareStrings);
  return expressions.map((expression) => ({ expression, variables, params }));
}

function extractTsModelGuards(source: string, fileName: string): ExtractedModelGuards {
  const empty: ExtractedModelGuards = { actions: [], constants: Object.create(null) };
  try {
    const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
    const moduleVars = new Set<string>();

    for (const stmt of sourceFile.statements) {
      if (ts.isVariableStatement(stmt)) {
        const flags = ts.getCombinedNodeFlags(stmt.declarationList);
        const isLetOrVar = (flags & ts.NodeFlags.Const) === 0;
        if (isLetOrVar) {
          for (const decl of stmt.declarationList.declarations) {
            if (ts.isIdentifier(decl.name)) {
              moduleVars.add(decl.name.text);
            }
          }
        }
      }
    }

    const actions: ExtractedActionGuards[] = [];

    const inspectFunction = (
      name: string,
      fn: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
    ): void => {
      if (isBooleanReturnType(fn.type)) {
        return;
      }
      if (!fn.body || !ts.isBlock(fn.body)) {
        return;
      }
      if (!bodyContainsAssignment(fn.body)) {
        return;
      }
      const params: string[] = [];
      for (const param of fn.parameters) {
        if (ts.isIdentifier(param.name)) {
          params.push(param.name.text);
        }
      }

      const guards: ExtractedGuardSpec[] = [];
      for (const stmt of fn.body.statements) {
        if (!ts.isIfStatement(stmt)) {
          break;
        }
        if (stmt.elseStatement !== undefined || !isBareReturnStatement(stmt.thenStatement)) {
          break;
        }
        guards.push(...collectTsGuardSpecs(stmt.expression, sourceFile, moduleVars, params));
      }

      actions.push({
        action: name,
        params,
        guards,
      });
    };

    for (const stmt of sourceFile.statements) {
      if (!hasExportModifier(stmt)) {
        continue;
      }
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        inspectFunction(stmt.name.text, stmt);
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (
            ts.isIdentifier(decl.name) &&
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer))
          ) {
            inspectFunction(decl.name.text, decl.initializer);
          }
        }
      }
    }

    actions.sort((a, b) => compareStrings(a.action, b.action));
    return { actions, constants: Object.create(null) };
  } catch {
    return empty;
  }
}

export function extractModelGuards(opts: {
  sourceKind: ModelSourceKind;
  entryPath: string;
  entrySource: string;
  configSource?: string;
}): ExtractedModelGuards {
  const key = `${opts.sourceKind}\0${opts.entryPath}\0${opts.entrySource}\0${opts.configSource ?? ""}`;
  const cached = cacheGet(modelGuardsCache, key);
  if (cached) {
    return cached;
  }
  const result =
    opts.sourceKind === "tla"
      ? extractTlaModelGuards(opts.entrySource, opts.configSource)
      : extractTsModelGuards(opts.entrySource, opts.entryPath);
  cacheSet(modelGuardsCache, key, result);
  return result;
}

/* -------------------------------------------------------------------------- */
/*  Safe Guard Expression Evaluator (no eval / no Function)                   */
/* -------------------------------------------------------------------------- */

type GuardToken =
  | { type: "string"; value: string }
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "punct"; value: string };

const TWO_OR_THREE_CHAR_OPS = [
  "===",
  "!==",
  "==",
  "!=",
  "/=",
  "<=",
  ">=",
  "&&",
  "||",
  "=>",
  "/\\",
  "\\/",
];

function tokenizeGuard(input: string): GuardToken[] | null {
  const tokens: GuardToken[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let str = "";
      let closed = false;
      while (j < input.length) {
        const cur = input[j];
        if (cur === "\\" && j + 1 < input.length) {
          str += input[j + 1];
          j += 2;
          continue;
        }
        if (cur === quote) {
          closed = true;
          j += 1;
          break;
        }
        str += cur;
        j += 1;
      }
      if (!closed) {
        return null;
      }
      tokens.push({ type: "string", value: str });
      i = j;
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) {
        j += 1;
      }
      const num = Number(input.slice(i, j));
      if (!Number.isFinite(num)) {
        return null;
      }
      tokens.push({ type: "number", value: num });
      i = j;
      continue;
    }

    // TLA+ word operators starting with backslash (\in, \notin, \subseteq)
    if (ch === "\\") {
      const rest = input.slice(i);
      const wordMatch = /^\\(notin|in|subseteq)\b/.exec(rest);
      if (wordMatch) {
        tokens.push({ type: "op", value: wordMatch[0] });
        i += wordMatch[0].length;
        continue;
      }
      if (rest.startsWith("\\/")) {
        tokens.push({ type: "op", value: "\\/" });
        i += 2;
        continue;
      }
      return null;
    }

    // Multi-char operators
    const matchedMulti = TWO_OR_THREE_CHAR_OPS.find((op) => input.startsWith(op, i));
    if (matchedMulti) {
      tokens.push({ type: "op", value: matchedMulti });
      i += matchedMulti.length;
      continue;
    }

    // Single-char operators
    if ("=<>!~#".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    // Punctuation
    if ("(){}[],".includes(ch)) {
      tokens.push({ type: "punct", value: ch });
      i += 1;
      continue;
    }

    // Identifier
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[A-Za-z0-9_$]/.test(input[j])) {
        j += 1;
      }
      tokens.push({ type: "ident", value: input.slice(i, j) });
      i = j;
      continue;
    }

    // Unsupported character / syntax
    return null;
  }

  return tokens;
}

const UNKNOWN = Symbol("UNKNOWN");
type EvalValue = unknown;

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a === "object" && a !== null && typeof b === "object" && b !== null) {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

function evaluateGuardExpression(
  expression: string,
  vars: Record<string, unknown>,
  constants: Record<string, unknown>,
  params: ReadonlySet<string>,
): boolean | null {
  const tokens = tokenizeGuard(expression);
  if (!tokens || tokens.length === 0) {
    return null;
  }

  let pos = 0;

  const peek = (): GuardToken | undefined => tokens[pos];
  const consume = (): GuardToken | undefined => {
    const tok = tokens[pos];
    pos += 1;
    return tok;
  };
  const matchOp = (...ops: string[]): string | undefined => {
    const tok = peek();
    if (tok?.type === "op" && ops.includes(tok.value)) {
      pos += 1;
      return tok.value;
    }
    return undefined;
  };
  const matchPunct = (punct: string): boolean => {
    const tok = peek();
    if (tok?.type === "punct" && tok.value === punct) {
      pos += 1;
      return true;
    }
    return false;
  };

  const parseImplies = (): EvalValue => {
    const left = parseOr();
    if (matchOp("=>")) {
      const right = parseImplies();
      if (left === false) {
        return true;
      }
      if (right === true) {
        return true;
      }
      if (typeof left === "boolean" && typeof right === "boolean") {
        return !left || right;
      }
      return UNKNOWN;
    }
    return left;
  };

  const parseOr = (): EvalValue => {
    let left = parseAnd();
    while (matchOp("||", "\\/")) {
      const right = parseAnd();
      if (left === true || right === true) {
        left = true;
      } else if (left === false && right === false) {
        left = false;
      } else {
        left = UNKNOWN;
      }
    }
    return left;
  };

  const parseAnd = (): EvalValue => {
    let left = parseComparison();
    while (matchOp("&&", "/\\")) {
      const right = parseComparison();
      if (left === false || right === false) {
        left = false;
      } else if (left === true && right === true) {
        left = true;
      } else {
        left = UNKNOWN;
      }
    }
    return left;
  };

  const parseComparison = (): EvalValue => {
    const left = parseUnary();
    const op = matchOp(
      "===",
      "!==",
      "==",
      "!=",
      "=",
      "/=",
      "#",
      "<",
      "<=",
      ">",
      ">=",
      "\\in",
      "\\notin",
    );
    if (!op) {
      return left;
    }
    const right = parseUnary();
    if (left === UNKNOWN || right === UNKNOWN) {
      return UNKNOWN;
    }
    switch (op) {
      case "=":
      case "==":
      case "===":
        return valuesEqual(left, right);
      case "/=":
      case "#":
      case "!=":
      case "!==":
        return !valuesEqual(left, right);
      case "<":
        return typeof left === "number" && typeof right === "number" ? left < right : UNKNOWN;
      case "<=":
        return typeof left === "number" && typeof right === "number" ? left <= right : UNKNOWN;
      case ">":
        return typeof left === "number" && typeof right === "number" ? left > right : UNKNOWN;
      case ">=":
        return typeof left === "number" && typeof right === "number" ? left >= right : UNKNOWN;
      case "\\in":
        return Array.isArray(right) ? right.some((item) => valuesEqual(left, item)) : UNKNOWN;
      case "\\notin":
        return Array.isArray(right) ? !right.some((item) => valuesEqual(left, item)) : UNKNOWN;
      default:
        return UNKNOWN;
    }
  };

  const parseUnary = (): EvalValue => {
    if (matchOp("!", "~")) {
      const operand = parseUnary();
      return typeof operand === "boolean" ? !operand : UNKNOWN;
    }
    return parsePrimary();
  };

  const parsePrimary = (): EvalValue => {
    const tok = peek();
    if (!tok) {
      return UNKNOWN;
    }

    if (tok.type === "punct" && tok.value === "(") {
      consume();
      const inner = parseImplies();
      if (!matchPunct(")")) {
        return UNKNOWN;
      }
      return inner;
    }

    if (tok.type === "punct" && tok.value === "{") {
      consume();
      const elements: unknown[] = [];
      if (!matchPunct("}")) {
        while (true) {
          const item = parseImplies();
          if (item === UNKNOWN) {
            return UNKNOWN;
          }
          elements.push(item);
          if (matchPunct(",")) {
            continue;
          }
          if (!matchPunct("}")) {
            return UNKNOWN;
          }
          break;
        }
      }
      return elements;
    }

    if (tok.type === "string" || tok.type === "number") {
      consume();
      return tok.value;
    }

    if (tok.type === "ident") {
      consume();
      const name = tok.value;

      // Built-in Cardinality(x)
      if (name === "Cardinality" && matchPunct("(")) {
        const arg = parseImplies();
        if (!matchPunct(")")) {
          return UNKNOWN;
        }
        return Array.isArray(arg) ? arg.length : UNKNOWN;
      }

      if (name === "true" || name === "TRUE") {
        return true;
      }
      if (name === "false" || name === "FALSE") {
        return false;
      }
      if (name === "null") {
        return null;
      }
      if (name === "undefined") {
        return undefined;
      }

      if (params.has(name) || PROHIBITED_KEYS.has(name)) {
        return UNKNOWN;
      }

      let value: unknown;
      if (Object.hasOwn(vars, name)) {
        value = vars[name];
      } else if (Object.hasOwn(constants, name)) {
        value = constants[name];
      } else {
        return UNKNOWN;
      }

      // Support indexing e.g. `arr[1]`
      while (matchPunct("[")) {
        const indexVal = parseImplies();
        if (!matchPunct("]")) {
          return UNKNOWN;
        }
        if (value === null || typeof value !== "object" || indexVal === UNKNOWN) {
          return UNKNOWN;
        }
        const key = String(indexVal);
        if (PROHIBITED_KEYS.has(key) || !Object.hasOwn(value, key)) {
          return UNKNOWN;
        }
        value = (value as Record<string, unknown>)[key];
      }

      return value;
    }

    return UNKNOWN;
  };

  try {
    const result = parseImplies();
    if (pos !== tokens.length) {
      return null;
    }
    return typeof result === "boolean" ? result : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Sandboxed .view.mjs explainDisabled(action, vars) Hook                    */
/* -------------------------------------------------------------------------- */

function loadSandboxedExplainDisabled(
  viewSource: string,
): ((action: string, vars: Record<string, unknown>) => string | undefined) | null {
  if (
    /\bimport\s*(?:[\s{*'"(]|\bfrom\b)/.test(viewSource) ||
    /\bexport\s+[\s\S]*?\bfrom\s*["']/.test(viewSource) ||
    /\brequire\s*\(/.test(viewSource)
  ) {
    return null;
  }

  const exportNames: string[] = [];
  let transformed = viewSource.replace(
    /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name: string) => {
      exportNames.push(name);
      return `const ${name}`;
    },
  );
  transformed = transformed.replace(
    /^\s*export\s+function\s+([A-Za-z_$][\w$]*)\b/gm,
    (_match, name: string) => {
      exportNames.push(name);
      return `function ${name}`;
    },
  );
  let hasDefaultExport = false;
  transformed = transformed.replace(/^\s*export\s+default\s+/gm, () => {
    hasDefaultExport = true;
    return "const __defaultExport = ";
  });

  const exportLines = exportNames.map(
    (name) =>
      `Object.defineProperty(__exports, ${JSON.stringify(name)}, { value: ${name}, enumerable: true });`,
  );
  if (hasDefaultExport) {
    exportLines.push(
      `if (__defaultExport && typeof __defaultExport === "object") { for (const [k, v] of Object.entries(__defaultExport)) { if (k !== "__proto__" && k !== "constructor" && k !== "prototype") Object.defineProperty(__exports, k, { value: v, enumerable: true }); } }`,
    );
  }

  const wrapped = `"use strict";\n(() => {\n${transformed}\nconst __exports = Object.create(null);\n${exportLines.join("\n")}\nreturn __exports;\n})()`;

  try {
    const sandbox = Object.create(null) as vm.Context;
    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
    });
    const loadScript = new vm.Script(wrapped, { filename: "flow-studio-view.mjs" });
    const loaded = loadScript.runInContext(context, { timeout: VIEW_EVAL_TIMEOUT_MS }) as
      | Record<string, unknown>
      | undefined;
    if (!loaded || typeof loaded.explainDisabled !== "function") {
      return null;
    }

    // Store exports reference on a non-enumerable slot inside the isolated context
    Object.defineProperty(sandbox, "__flowStudioExports", {
      value: loaded,
      enumerable: false,
      writable: false,
      configurable: false,
    });

    const hasExplainScript = new vm.Script(
      `"use strict";\n(() => {\nreturn typeof __flowStudioExports.explainDisabled === "function";\n})()`,
      { filename: "flow-studio-view-explain.mjs" },
    );
    if (hasExplainScript.runInContext(context, { timeout: VIEW_EVAL_TIMEOUT_MS }) !== true) {
      return null;
    }

    return (action: string, vars: Record<string, unknown>): string | undefined => {
      try {
        const actionLit = JSON.stringify(JSON.stringify(action));
        const varsLit = JSON.stringify(JSON.stringify(vars));
        const callSource = `"use strict";\n(() => {\ntry {\nconst __fn = __flowStudioExports.explainDisabled;\nif (typeof __fn !== "function") return undefined;\nconst __res = __fn(JSON.parse(${actionLit}), JSON.parse(${varsLit}));\nreturn typeof __res === "string" ? __res : undefined;\n} catch { return undefined; }\n})()`;
        const result = vm.runInContext(callSource, context, { timeout: VIEW_EVAL_TIMEOUT_MS });
        if (typeof result === "string") {
          const trimmed = result.trim();
          return trimmed.length > 0 ? trimmed : undefined;
        }
        return undefined;
      } catch {
        return undefined;
      }
    };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Public API                                                                */
/* -------------------------------------------------------------------------- */

function annotateGuard(
  spec: ExtractedGuardSpec,
  vars: Record<string, unknown>,
  constants: Record<string, unknown>,
): DisabledActionGuard {
  const liveValues: Record<string, unknown> = Object.create(null);
  for (const varName of spec.variables) {
    if (!PROHIBITED_KEYS.has(varName) && Object.hasOwn(vars, varName)) {
      liveValues[varName] = vars[varName];
    }
  }
  const satisfied = evaluateGuardExpression(spec.expression, vars, constants, new Set(spec.params));
  return {
    expression: spec.expression,
    satisfied,
    liveValues,
  };
}

export function explainDisabledActions(
  options: ExplainDisabledOptions,
): DisabledActionExplanation[] {
  const extracted = extractModelGuards({
    sourceKind: options.sourceKind,
    entryPath: options.entryPath,
    entrySource: options.entrySource,
    configSource: options.configSource,
  });

  const disabledSpecs = extracted.actions.filter(
    (entry) => !options.enabledActions.has(entry.action),
  );
  if (disabledSpecs.length === 0) {
    return [];
  }

  const explainHook =
    typeof options.viewSource === "string" && options.viewSource.trim().length > 0
      ? loadSandboxedExplainDisabled(options.viewSource)
      : null;

  return disabledSpecs
    .sort((a, b) => compareStrings(a.action, b.action))
    .map((entry): DisabledActionExplanation => {
      const guards = entry.guards.map((spec) =>
        annotateGuard(spec, options.vars, extracted.constants),
      );
      const customReason = explainHook ? explainHook(entry.action, options.vars) : undefined;
      return {
        action: entry.action,
        guards,
        ...(customReason !== undefined ? { customReason } : {}),
      };
    });
}

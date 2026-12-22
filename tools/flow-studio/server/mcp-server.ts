import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import type { FlowStudioToolCore } from "./tool-core.ts";

function jsonResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
  };
}

export function createFlowStudioMcpServer(toolCore: FlowStudioToolCore): McpServer {
  const server = new McpServer({
    name: "kora-flow-studio",
    version: "0.1.0",
  });

  server.registerTool(
    "list_models",
    {
      description:
        "List all discovered formal flow models (.tla and .tla.ts) in the repository. Read-only.",
      inputSchema: {},
    },
    async () => {
      try {
        return jsonResult(await toolCore.listModels());
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "read_model",
    {
      description:
        "Read an allowlisted repository model, config, machine, or view file. Read-only.",
      inputSchema: {
        path: z.string().min(1).describe("Repo-relative file path within allowed roots"),
      },
    },
    async ({ path }) => {
      try {
        return jsonResult(await toolCore.readModel({ path }));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "update_flow_brief",
    {
      description:
        "Create or patch the in-memory Socratic FlowBrief for an Architect session. Never writes to disk.",
      inputSchema: {
        sessionId: z.string().min(1),
        title: z.string().optional(),
        tier: z.enum(["A", "B"]).optional(),
        actors: z.array(z.string()).optional(),
        states: z.array(z.string()).optional(),
        triggers: z.array(z.string()).optional(),
        failureModes: z.array(z.string()).optional(),
        invariants: z.array(z.string()).optional(),
        mustReachJourneys: z.array(z.string()).optional(),
        openQuestions: z.array(z.string()).optional(),
        notes: z.string().optional(),
      },
    },
    async ({ sessionId, ...patch }) => {
      try {
        return jsonResult(toolCore.updateFlowBrief({ sessionId, patch }));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "check_draft",
    {
      description:
        "Model-check a draft formal flow in memory (never touches disk) and update the live Flow Studio preview.",
      inputSchema: {
        modelId: z.string().optional(),
        sourceKind: z.enum(["tla", "tla-ts"]).optional(),
        entryPath: z.string().min(1),
        files: z.record(z.string(), z.string()),
        viewSource: z.string().nullable().optional(),
        limits: z
          .object({
            maxStates: z.number().int().min(1).max(10_000).optional(),
            timeoutMs: z.number().int().min(20).max(10_000).optional(),
          })
          .optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(await toolCore.checkDraft(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "audit_draft_vacuity",
    {
      description:
        "Run the 5-layer anti-vacuity audit (dead actions, non-stuttering, positive scenarios, implication antecedents, and in-memory mutant kills). Non-destructive.",
      inputSchema: {
        modelId: z.string().min(1),
        draft: z
          .object({
            sourceKind: z.enum(["tla", "tla-ts"]).optional(),
            entryPath: z.string().min(1),
            files: z.record(z.string(), z.string()),
            viewSource: z.string().nullable().optional(),
          })
          .optional(),
      },
    },
    async ({ modelId, draft }) => {
      try {
        return jsonResult(await toolCore.auditDraftVacuity({ modelId, draft }));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "simulate_trace",
    {
      description:
        "Inspect initial states, step enabled/disabled actions, find BFS witnesses, or walk an action sequence on the indexed concrete state graph. Non-destructive.",
      inputSchema: {
        modelId: z.string().min(1),
        mode: z.enum(["initial", "step", "witness", "walk"]),
        stateId: z.string().optional(),
        actions: z.array(z.string()).optional(),
        targetBucketId: z.string().optional(),
        targetStateId: z.string().optional(),
        targetAction: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(toolCore.simulateTrace(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "propose_save_and_tdd_kit",
    {
      description:
        "Validate target paths against the allowlist and return proposed Tier A/B model + Red-first Vitest TDD kit diffs, Plain-English contract claims, and Spec Handoff Markdown. Strictly non-destructive (ZERO disk writes).",
      inputSchema: {
        modelId: z.string().min(1),
        tier: z.enum(["A", "B"]).optional(),
        targetDir: z.string().optional(),
        baseName: z.string().optional(),
        includePropertyAdapter: z.boolean().optional(),
        sourceKind: z.enum(["tla", "tla-ts"]).optional(),
        entryPath: z.string().optional(),
        draftFiles: z.record(z.string(), z.string()).optional(),
        viewSource: z.string().nullable().optional(),
      },
    },
    async (args) => {
      try {
        return jsonResult(await toolCore.proposeSaveAndTddKit(args));
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}

export async function handleMcpHttpRequest(
  request: Request,
  toolCore: FlowStudioToolCore,
): Promise<Response> {
  const server = createFlowStudioMcpServer(toolCore);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

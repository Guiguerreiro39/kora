import readline from "node:readline";

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Number.POSITIVE_INFINITY });

let receivedMcpServers = [];
let nextReqId = 100;
const pendingRequests = new Map();
const activeSessionId = "fixture-session-1";
let cancelled = false;

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendClientRequest(method, params) {
  const id = nextReqId;
  nextReqId += 1;
  return new Promise((resolve) => {
    pendingRequests.set(id, resolve);
    send({ jsonrpc: "2.0", id, method, params });
  });
}

rl.on("line", async (line) => {
  if (!line.trim()) {
    return;
  }
  const msg = JSON.parse(line);

  // Handle responses to our outbound session/request_permission calls
  if (msg.id !== undefined && !msg.method && pendingRequests.has(msg.id)) {
    const resolve = pendingRequests.get(msg.id);
    pendingRequests.delete(msg.id);
    resolve(msg.result);
    return;
  }

  if (msg.method === "initialize") {
    if (process.env.MOCK_ACP_HANG_INIT === "1") {
      return;
    }
    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        protocolVersion: 1,
        agentCapabilities: { loadSession: false },
        agentInfo: { name: "mock-acp-agent", version: "0.1.0" },
      },
    });
    return;
  }

  if (msg.method === "session/new") {
    receivedMcpServers = msg.params?.mcpServers ?? [];
    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: { sessionId: activeSessionId },
    });
    return;
  }

  if (msg.method === "session/cancel") {
    cancelled = true;
    return;
  }

  if (msg.method === "session/prompt") {
    cancelled = false;
    const promptText = msg.params?.prompt?.[0]?.text ?? "";

    // Stream a thought chunk
    send({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        sessionId: msg.params.sessionId,
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Checking sandbox permissions and MCP registration." },
        },
      },
    });

    if (promptText.includes("WAIT_FOR_CANCEL")) {
      setTimeout(() => {
        send({
          jsonrpc: "2.0",
          id: msg.id,
          result: { stopReason: cancelled ? "cancelled" : "end_turn" },
        });
      }, 200);
      return;
    }

    if (promptText.includes("HANG_FOREVER")) {
      // Intentionally ignore session/prompt completion to test explicit cancel & safety timeout.
      send({
        jsonrpc: "2.0",
        method: "session/update",
        params: {
          sessionId: msg.params.sessionId,
          update: {
            sessionUpdate: "tool_call",
            toolCallId: "tc-hang",
            title: "check_draft",
            status: "in_progress",
          },
        },
      });
      return;
    }

    if (promptText.includes("SLOW_DETACH")) {
      send({
        jsonrpc: "2.0",
        method: "session/update",
        params: {
          sessionId: msg.params.sessionId,
          update: {
            sessionUpdate: "tool_call",
            toolCallId: "tc-slow",
            title: "check_draft",
            status: "in_progress",
          },
        },
      });
      setTimeout(async () => {
        if (cancelled) {
          send({
            jsonrpc: "2.0",
            id: msg.id,
            result: { stopReason: "cancelled" },
          });
          return;
        }
        await sendClientRequest("session/request_permission", {
          sessionId: msg.params.sessionId,
          toolCall: {
            toolCallId: "tc-slow-perm",
            name: "kora-flow-studio__check_draft",
            title: "check_draft",
            kind: "other",
          },
          options: [
            { optionId: "allow-slow", name: "Allow", kind: "allow_once" },
            { optionId: "deny-slow", name: "Deny", kind: "reject_once" },
          ],
        });
        send({
          jsonrpc: "2.0",
          method: "session/update",
          params: {
            sessionId: msg.params.sessionId,
            update: {
              sessionUpdate: "tool_call_update",
              toolCallId: "tc-slow",
              title: "check_draft",
              status: "completed",
            },
          },
        });
        send({
          jsonrpc: "2.0",
          method: "session/update",
          params: {
            sessionId: msg.params.sessionId,
            update: {
              sessionUpdate: "agent_message_chunk",
              content: { type: "text", text: "Completed after client disconnect." },
            },
          },
        });
        send({
          jsonrpc: "2.0",
          id: msg.id,
          result: { stopReason: "end_turn" },
        });
      }, 180);
      return;
    }

    // 1. Request permission for safe Flow Studio MCP tool -> expect allow_once
    const safePerm = await sendClientRequest("session/request_permission", {
      sessionId: msg.params.sessionId,
      toolCall: {
        toolCallId: "tc-safe",
        name: "kora-flow-studio__check_draft",
        title: "check_draft",
        kind: "other",
      },
      options: [
        { optionId: "allow-1", name: "Allow", kind: "allow_once" },
        { optionId: "deny-1", name: "Deny", kind: "reject_once" },
      ],
    });

    // 2. Request permission for shell execution -> expect reject_once
    const shellPerm = await sendClientRequest("session/request_permission", {
      sessionId: msg.params.sessionId,
      toolCall: {
        toolCallId: "tc-shell",
        name: "bash",
        title: "Run rm -rf",
        kind: "execute",
      },
      options: [
        { optionId: "allow-2", name: "Allow", kind: "allow_once" },
        { optionId: "deny-2", name: "Deny", kind: "reject_once" },
      ],
    });

    // 3. Request permission for direct filesystem write -> expect reject_once
    const writePerm = await sendClientRequest("session/request_permission", {
      sessionId: msg.params.sessionId,
      toolCall: {
        toolCallId: "tc-write",
        name: "write_file",
        title: "Overwrite arbitrary source",
        kind: "edit",
      },
      options: [
        { optionId: "allow-3", name: "Allow", kind: "allow_once" },
        { optionId: "deny-3", name: "Deny", kind: "reject_once" },
      ],
    });

    const summary = JSON.stringify({
      mcpServers: receivedMcpServers,
      safePerm: safePerm?.outcome,
      shellPerm: shellPerm?.outcome,
      writePerm: writePerm?.outcome,
    });

    send({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        sessionId: msg.params.sessionId,
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: summary },
        },
      },
    });

    send({
      jsonrpc: "2.0",
      id: msg.id,
      result: { stopReason: "end_turn" },
    });
  }
});

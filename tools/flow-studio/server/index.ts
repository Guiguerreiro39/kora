import { serve } from "@hono/node-server";
import { createFlowStudioApp } from "./app.ts";

const port = Number(process.env.FLOW_STUDIO_PORT ?? 4310);
const hostname = "127.0.0.1";

const { app, workerHost, agentRunner } = createFlowStudioApp();

const server = serve(
  {
    fetch: app.fetch,
    hostname,
    port,
  },
  (info) => {
    console.log(`Kora Flow Studio server listening on http://${info.address}:${info.port}`);
  },
);

const shutdown = async () => {
  await Promise.all([agentRunner.dispose(), workerHost.dispose()]);
  server.close();
  process.exit(0);
};

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});

import viteReact from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

const sharedTestConfig = {
  globals: true,
  environment: "happy-dom" as const,
  testTimeout: 15_000,
  hookTimeout: 15_000,
  setupFiles: ["src/test/setup.ts"],
};

export default defineConfig({
  plugins: [tsconfigPaths(), viteReact()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          ...sharedTestConfig,
          name: "unit",
          include: ["src/**/*.{test,spec}.{ts,tsx}"],
          exclude: ["src/test/server.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          ...sharedTestConfig,
          name: "server",
          include: ["src/test/server.test.ts"],
        },
      },
    ],
  },
});

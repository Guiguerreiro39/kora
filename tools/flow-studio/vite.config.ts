import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const STUDIO_DIR = import.meta.dirname;
const WEB_PUBLIC_DIR = path.resolve(STUDIO_DIR, "../../web/public");
const API_PORT = Number(process.env.FLOW_STUDIO_PORT ?? 4310);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: WEB_PUBLIC_DIR,
  worker: {
    format: "es",
  },
  server: {
    host: "127.0.0.1",
    port: 4311,
    strictPort: false,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${API_PORT}`,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    copyPublicDir: true,
  },
});

/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The api the development server forwards /api to (`npm run dev`); in production the api serves the built files itself.
const api = process.env["IDTRACK_WEB_API"] ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: api, changeOrigin: false },
      // The texts for language models are the api's (written from its OpenAPI document).
      "/llms.txt": { target: api, changeOrigin: false },
      "/llms-full.txt": { target: api, changeOrigin: false },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    proxy: { "/api": { target: api }, "/llms.txt": { target: api }, "/llms-full.txt": { target: api } },
  },
  // The manifest names each module's chunk, read by scripts/prerender.ts to preload a page's code with its frame.
  build: { target: "es2022", sourcemap: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 400, manifest: true },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup.ts"],
    restoreMocks: true,
    // A test's time is no measure of the code on a shared, loaded machine: the limit only stops a test that hangs.
    testTimeout: 30_000,
  },
});

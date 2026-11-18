import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Single source of truth (repo root); baked into the bundle at build time so the
// rail can show it offline. The release gateway numbers each release (F-REL-005).
// Degrade gracefully if it isn't in the build context (never fail the build on it).
let ver: { version: string; build: string } = { version: "0.0.0", build: "0000000" };
try {
  ver = JSON.parse(readFileSync(fileURLToPath(new URL("../../build-info.json", import.meta.url)), "utf8"));
} catch {
  console.warn("[vite] build-info.json not found — using placeholder build stamp");
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(ver.version),
    __APP_BUILD__: JSON.stringify(ver.build),
  },
  plugins: [react()],
  server: {
    // The dev preview sets PREVIEW_WEB_PORT, PREVIEW_BIND and PREVIEW_API_PORT (scripts/preview.sh); a plain `pnpm dev` keeps 5173 and 3001.
    port: Number(process.env.PREVIEW_WEB_PORT ?? 5173),
    host: process.env.PREVIEW_BIND ?? "localhost",
    allowedHosts: true,
    // Dev: proxy API calls to the local @cast/api server. In production nginx
    // does this (SOC-style).
    proxy: {
      "/api": `http://127.0.0.1:${process.env.PREVIEW_API_PORT ?? 3001}`,
    },
  },
});

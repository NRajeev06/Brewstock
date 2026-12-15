import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.js",
  outputDir: "../../node_modules/.cache/brewstock-qa",
  fullyParallel: true,
  workers: 3,
  timeout: 120_000,
  expect: { timeout: 8_000 },
  reporter: "list",
  use: {
    baseURL,
    browserName: "chromium",
    channel: process.platform === "win32" ? "msedge" : undefined,
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    url: baseURL,
    timeout: 30_000,
  },
});

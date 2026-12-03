import { defineConfig, devices } from "@playwright/test";

// Browser and contract tests against the PRODUCTION bundle (`npm run build` -> dist/,
// `npm run build:contract` -> dist-contract/). WebKit stands in for macOS (WKWebView),
// Chromium for Windows (WebView2). See docs/TARGETS.md.
export const APP_ORIGIN = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "tests",
  testMatch: ["browser/**/*.spec.ts", "contract/**/*.spec.ts"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "dot",
  use: { baseURL: APP_ORIGIN, trace: "off" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    {
      command: "npx vite preview --host 127.0.0.1 --port 4173 --strictPort",
      url: APP_ORIGIN,
      reuseExistingServer: !process.env.CI,
    },
  ],
});

import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit and repo tests. Browser and contract tests run in Playwright (playwright.config.ts).
// Component tests opt into jsdom with a `// @vitest-environment jsdom` first line.
export default defineConfig({
  plugins: [react()],
  test: {
    include: ["src/**/*.test.{ts,tsx}", "tests/unit/**/*.test.{ts,tsx}", "tests/repo/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup/vitest.setup.ts"],
  },
});

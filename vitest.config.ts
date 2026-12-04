import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const TESTS = ["src/**/*.test.{ts,tsx}", "tests/unit/**/*.test.{ts,tsx}", "tests/repo/**/*.test.ts"];
// A test that builds a separate cargo project runs on its own, after the parallel pool has
// finished, so its build cannot starve other tests of CPU (orchestrator ruling I).
const CARGO_BUILD_TESTS = ["tests/repo/us-044-version.test.ts"];

// Unit and repo tests. Browser and contract tests run in Playwright (playwright.config.ts).
// Component tests opt into jsdom with a `// @vitest-environment jsdom` first line.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    setupFiles: ["tests/setup/vitest.setup.ts"],
    projects: [
      { extends: true, test: { name: "unit", include: TESTS, exclude: CARGO_BUILD_TESTS, sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "cargo-build", include: CARGO_BUILD_TESTS, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
});

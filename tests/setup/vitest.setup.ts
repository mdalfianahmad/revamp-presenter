// Shared Vitest setup. Keep it small: tests use fixed dates and fixture versions,
// never "today" or the current app version (CLAUDE.md).
import { afterEach } from "vitest";

afterEach(async () => {
  if (typeof document !== "undefined") {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
  }
});

// US-052-AC14: each browser feature the tablet page's stream and scaling rely on has a row in
// docs/TARGETS.md naming a contract test that exists and that runs in both engines (Playwright's
// chromium and webkit projects run every file under tests/contract).
import { describe, expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { tableAfterHeading } from "../harness/targets";

const table = tableAfterHeading(readFileSync("docs/TARGETS.md", "utf8"), "Browser and OS APIs")!;
const contractOf = (needle: string) => {
  const row = table.rows.find((r) => r[0].includes(needle));
  return row ? row[2].split(",").map((p) => p.trim().replace(/`/g, "")) : [];
};

describe("US-052 contracts of the tablet page", () => {
  for (const [feature, needle] of [
    ["the stream (EventSource)", "unnamed `message` events"],
    ["the scaling (transform, resize)", "translate() scale()"],
    ["the reload rule (sessionStorage, reload)", "sessionStorage"],
    ["the fetch ahead (Image, immutable cache)", "new Image().src"],
    ["full screen on the first touch", "requestFullscreen"],
  ] as const) {
    test(`US-052-AC14: ${feature} has a TARGETS row with a contract test that exists`, () => {
      const files = contractOf(needle);
      expect(files.length, needle).toBeGreaterThan(0);
      for (const f of files) {
        expect(f.startsWith("tests/contract/us-052-"), f).toBe(true);
        expect(existsSync(f), f).toBe(true);
        expect(readFileSync(f, "utf8").includes("US-052-AC"), f).toBe(true);
      }
    });
  }

  test("US-052-AC14: the page's retry number is the server's: REMOTE_PAGE.retryMs equals TABLET_RETRY in limits.rs", async () => {
    const { REMOTE_PAGE } = await import("../../src/remote/limits");
    const rust = readFileSync("src-tauri/core/src/remote/limits.rs", "utf8");
    const seconds = Number(/TABLET_RETRY: Duration = Duration::from_secs\((\d+)\)/.exec(rust)![1]);
    expect(REMOTE_PAGE.retryMs).toBe(seconds * 1000);
  });
});

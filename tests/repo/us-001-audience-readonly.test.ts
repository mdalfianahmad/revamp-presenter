import { describe, expect, test } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("audience page source", () => {
  test("US-001-AC3: no source under src/audience uses the host bridge or a state-changing bridge method", () => {
    const offenders = files("src/audience").filter((f) => {
      const s = readFileSync(f, "utf8");
      return /\bHostBridge\b|\bpublishPresenting\b|getHostBridge\b|\.host\b/.test(s);
    });
    expect(offenders).toEqual([]);
  });

  test("US-001-AC3: the audience window capability grants no state-changing command", () => {
    const cap = JSON.parse(readFileSync("src-tauri/capabilities/audience.json", "utf8")) as { windows: string[]; permissions: string[] };
    expect(cap.windows).toEqual(["audience"]);
    expect(cap.permissions.filter((p) => /publish|core:default|window:allow-set|webview:allow/.test(p))).toEqual([]);
  });
});

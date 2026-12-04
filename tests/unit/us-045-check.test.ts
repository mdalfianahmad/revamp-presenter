// US-045: the update check's logic, on fixture feeds and a fixed running version (US-045-AC9).
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { judgeFeed } from "../../src/updates/feed";
import { compareVersions, isNewer, parseVersion } from "../../src/updates/version";
import { checkForUpdate, UPDATE_CHECK_TIMEOUT_MS } from "../../src/updates/check";

const RUNNING = "1.4.0";
const feed = (name: string) => readFileSync(`tests/fixtures/updates/feed-${name}.json`, "utf8");

/** A timer the test fires by hand. */
function manualTimer() {
  const waits: { ms: number; fire: () => void }[] = [];
  return { waits, wait: (ms: number) => new Promise<void>((fire) => waits.push({ ms, fire })) };
}

describe("US-045 version comparison and feed reading", () => {
  test("US-045-AC9: running 1.4.0 against the fixture feeds 1.4.0, 1.4.1, 1.10.0, 1.3.9 and a malformed file", () => {
    expect(judgeFeed(feed("1.4.0"), RUNNING)).toEqual({ kind: "latest" });
    expect(judgeFeed(feed("1.4.1"), RUNNING)).toEqual({ kind: "available", version: "1.4.1" });
    expect(judgeFeed(feed("1.10.0"), RUNNING)).toEqual({ kind: "available", version: "1.10.0" });
    expect(judgeFeed(feed("1.3.9"), RUNNING)).toEqual({ kind: "latest" });
    expect(judgeFeed(feed("malformed"), RUNNING)).toEqual({ kind: "malformed" });
  });

  test("US-045-AC2: versions compare as three numbers, so 0.10.0 is higher than 0.9.0", () => {
    expect(isNewer("0.10.0", "0.9.0")).toBe(true);
    expect(isNewer("0.9.0", "0.10.0")).toBe(false);
    expect(isNewer("1.10.0", "1.9.9")).toBe(true);
    expect(isNewer("2.0.0", "1.99.99")).toBe(true);
    expect(isNewer("1.4.0", "1.4.0")).toBe(false);
    expect(compareVersions("10.0.0", "9.0.0")).toBeGreaterThan(0);
    expect(compareVersions("1.4.0", "1.4.0")).toBe(0);
    expect(parseVersion("1.4")).toBeNull();
    expect(parseVersion("1.4.0.1")).toBeNull();
    expect(parseVersion("v1.4.0")).toBeNull();
    expect(parseVersion("1.4.0-beta")).toBeNull();
    expect(parseVersion(" 1.4.0")).toBeNull();
    expect(() => compareVersions("1.4", "1.4.0")).toThrow();
  });

  test("US-045-AC3: a feed that is equal, lower or malformed in any way gives no update", () => {
    const base = JSON.parse(feed("1.4.1")) as Record<string, unknown>;
    const variant = (edit: (f: Record<string, unknown>) => void) => {
      const f = structuredClone(base);
      edit(f);
      return JSON.stringify(f);
    };
    const malformed = [
      "",
      "null",
      "[]",
      '"1.4.1"',
      "<html>Not Found</html>",
      variant((f) => delete f.version),
      variant((f) => (f.version = 141)),
      variant((f) => (f.version = "1.4")),
      variant((f) => (f.version = "v1.4.1")),
      variant((f) => (f.version = "1.4.1-beta.1")),
      variant((f) => delete f.platforms),
      variant((f) => (f.platforms = [])),
      variant((f) => (f.platforms = { "windows-x86_64": { url: "https://x.test/a.exe" } })),
      variant((f) => (f.platforms = { "windows-x86_64": { signature: "c2ln" } })),
      variant((f) => (f.platforms = { "windows-x86_64": "x" })),
    ];
    for (const text of malformed) expect(judgeFeed(text, RUNNING), text).toEqual({ kind: "malformed" });
    expect(judgeFeed(variant((f) => (f.version = "1.4.0")), RUNNING)).toEqual({ kind: "latest" });
    expect(judgeFeed(variant((f) => (f.version = "0.99.99")), RUNNING)).toEqual({ kind: "latest" });
    // A feed with no Windows entry (a macOS-only reader) still names the version.
    expect(judgeFeed(variant((f) => (f.platforms = {})), RUNNING)).toEqual({ kind: "available", version: "1.4.1" });
  });
});

describe("US-045 the check", () => {
  test("US-045-AC4: a failing feed request is a failed check (no update), whatever the error", async () => {
    for (const error of ["UPDATE-OFFLINE: dns error", "UPDATE-HTTP: 404", "UPDATE-NOT-CONFIGURED: no public key", "boom"]) {
      const t = manualTimer();
      const r = await checkForUpdate({ feed: () => Promise.reject(new Error(error)), running: RUNNING, wait: t.wait });
      expect(r.kind, error).toBe("failed");
      expect(r.kind === "failed" && r.cause, error).toBe(error.includes(":") ? error.split(":")[0] : undefined);
    }
  });

  test("US-045-AC4: a check that exceeds 10 seconds is a failed check with cause UPDATE-TIMEOUT", async () => {
    expect(UPDATE_CHECK_TIMEOUT_MS).toBe(10_000);
    const t = manualTimer();
    const pending = checkForUpdate({ feed: () => new Promise<string>(() => undefined), running: RUNNING, wait: t.wait });
    await Promise.resolve();
    expect(t.waits.map((w) => w.ms)).toEqual([10_000]);
    t.waits[0].fire();
    expect(await pending).toEqual({ kind: "failed", cause: "UPDATE-TIMEOUT" });
    // A feed that answers in time wins over the timer.
    const t2 = manualTimer();
    expect(await checkForUpdate({ feed: async () => feed("1.4.1"), running: RUNNING, wait: t2.wait })).toEqual({ kind: "available", version: "1.4.1" });
  });

  test("US-045-AC3: a malformed feed is reported as malformed (no banner), not as an update", async () => {
    const t = manualTimer();
    expect(await checkForUpdate({ feed: async () => feed("malformed"), running: RUNNING, wait: t.wait })).toEqual({ kind: "malformed" });
  });
});

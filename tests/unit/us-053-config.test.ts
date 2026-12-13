// Session 28: US-053-AC6. The `remote` config keys (PRD "Shared contracts", Tablet displays) reach a
// config file written by the previous version on first load; nothing else in the file changes.
// The previous version's file is a frozen fixture (tests/fixtures/config/v3-before-remote.json,
// written by hand in the shape version 3 saves), never generated from today's seed.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createMemoryBridge } from "../../src/platform/memory";
import { loadConfigStore } from "../../src/config/store";
import { migrate } from "../../src/config/migrate";
import { CONFIG_VERSION, seedConfig } from "../../src/config/seed";
import { createLogger } from "../../src/log/report";

const FIXTURE = readFileSync("tests/fixtures/config/v3-before-remote.json", "utf8");
const FIXED = { now: () => new Date("2026-12-13T10:00:00.000Z") };
/** PRD "Shared contracts", Tablet displays: the defaults, written out here, not read from the code. */
const DEFAULTS = { enabled: false, port: 8317, name: "revamp" };

async function open(file: string) {
  const mem = createMemoryBridge(null, { files: { "config.json": file } });
  const store = await loadConfigStore(mem.host, createLogger(mem.host, FIXED));
  return { mem, store };
}

describe("US-053-AC6: a config file of the previous version gains remote with the defaults; every other key is unchanged", () => {
  test("US-053-AC6: the frozen version 3 file loads as version 4 with remote at its defaults and every other key equal to the file", async () => {
    const before = JSON.parse(FIXTURE);
    expect(before.configVersion).toBe(3);
    expect(before.remote).toBeUndefined();
    const { mem, store } = await open(FIXTURE);
    const c = store.getState().config as unknown as Record<string, unknown>;
    expect(CONFIG_VERSION).toBe(4);
    expect(c.configVersion).toBe(4);
    expect(c.remote).toEqual(DEFAULTS);
    const { configVersion: _a, remote: _b, ...rest } = c;
    const { configVersion: _c, ...fileRest } = before;
    void [_a, _b, _c];
    expect(rest).toEqual(fileRest);
    expect(Object.keys(rest).sort()).toEqual(Object.keys(fileRest).sort());
    // What was written is the same, and no notice is shown.
    expect(JSON.parse(mem.files()["config.json"])).toEqual(c);
    expect(store.getState().notice).toBeNull();
  });

  test("US-053-AC6: the step adds remote only when it is missing; a remote the file already has is kept exactly", () => {
    const raw = { configVersion: 3, remote: { enabled: true, port: 9000, name: "hall-a", extra: "kept" } };
    expect(migrate(structuredClone(raw), 4)).toEqual({ ...raw, configVersion: 4 });
  });

  test("US-053-AC6: the step touches no other key, even ones of the wrong shape", () => {
    const raw = { configVersion: 3, display: "odd", idle: null, venueNote: [1, 2] };
    expect(migrate(structuredClone(raw), 4)).toEqual({ ...raw, configVersion: 4, remote: DEFAULTS });
  });

  test("US-053-AC6: a fresh install's seed has remote at the defaults (tablet displays off)", () => {
    expect(seedConfig().remote).toEqual(DEFAULTS);
    expect(seedConfig().configVersion).toBe(4);
  });

  test("US-053-AC6: a version 1 file passes every step and gains remote too", async () => {
    const { store } = await open(readFileSync("tests/fixtures/config/v1.json", "utf8"));
    expect(store.getState().config.configVersion).toBe(4);
    expect(store.getState().config.remote).toEqual(DEFAULTS);
  });
});

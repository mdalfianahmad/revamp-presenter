import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createMemoryBridge } from "../../src/platform/memory";
import { loadConfigStore } from "../../src/config/store";
import { MAWLID_MENU_ID, QASIDAH_LIST_ID, seedConfig } from "../../src/config/seed";
import { createLogger } from "../../src/log/report";

const fixture = (name: string) => readFileSync(`tests/fixtures/config/${name}`, "utf8");
const FIXED = { now: () => new Date("2026-12-03T10:00:00.000Z") };

async function open(files: Record<string, string> = {}, options: Parameters<typeof createMemoryBridge>[1] = {}) {
  const mem = createMemoryBridge(null, { files, ...options });
  const logger = createLogger(mem.host, FIXED);
  const store = await loadConfigStore(mem.host, logger);
  return { mem, store };
}

describe("US-002 config store (in-memory bridge)", () => {
  test("US-002-AC1: with no config file the app starts with the seed config and writes it", async () => {
    const { mem, store } = await open();
    expect(store.getState().config).toEqual(seedConfig());
    expect(store.getState().notice).toBeNull();
    const written = mem.files()["config.json"];
    expect(written).toBeDefined();
    expect(JSON.parse(written)).toEqual(seedConfig());
    expect(mem.mutations).toContain("configSave");
  });

  test("US-002-AC2: a save writes a temporary file and renames it over config.json", async () => {
    const { mem, store } = await open();
    const seen: string[][] = [];
    mem.onBetweenTempAndRename(() => seen.push(Object.keys(mem.files()).sort()));
    await store.update((c) => {
      c.idle.screen = "btb";
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain("config.json.tmp");
    expect(Object.keys(mem.files()).sort()).toEqual(["config.json"]);
    expect(JSON.parse(mem.files()["config.json"]).idle.screen).toBe("btb");
  });

  test("US-002-AC2: a write killed midway leaves the previous config.json byte-identical", async () => {
    const { mem, store } = await open();
    const before = mem.files()["config.json"];
    mem.killNextWriteAfterTemp();
    const result = await store.update((c) => {
      c.idle.screen = "btb";
    });
    expect(result.ok).toBe(false);
    expect(mem.files()["config.json"]).toBe(before);
    expect(store.getState().notice).toBe("CONFIG-SAVE");
  });

  test("US-002-AC3: two saves issued within 10 ms leave a file equal to the second, never a mix", async () => {
    // Save 1 is the seed written at start. The first update (save 2) is made much slower than the second: unless the store orders its saves,
    // the first would land last.
    const { mem, store } = await open({}, { saveDelayMs: (n) => (n === 2 ? 40 : 1) });
    const first = store.update((c) => {
      c.idle.screen = "revamp";
      c.text.defaultZoom = 100;
    });
    const second = store.update((c) => {
      c.idle.screen = "btb";
      c.text.defaultZoom = 240;
    });
    await Promise.all([first, second]);
    const file = JSON.parse(mem.files()["config.json"]);
    expect(file.idle.screen).toBe("btb");
    expect(file.text.defaultZoom).toBe(240);
    expect(mem.files()["config.json"]).toBe(JSON.stringify(store.getState().config, null, 2) + "\n");
  });

  test("US-002-AC4: a config.json that is not valid JSON is renamed to config.corrupt-1.json, the seed is loaded and the host sees the message", async () => {
    const { mem, store } = await open({ "config.json": "{ this is not json" });
    const files = mem.files();
    expect(files["config.corrupt-1.json"]).toBe("{ this is not json");
    expect(store.getState().config).toEqual(seedConfig());
    expect(JSON.parse(files["config.json"])).toEqual(seedConfig());
    expect(store.getState().notice).toBe("CONFIG-CORRUPT");
    expect(store.getState().noticeMessage).toBe("Settings file was damaged and has been reset. Code CONFIG-CORRUPT.");
  });

  test("US-002-AC4: the next free number is used when config.corrupt-1.json already exists", async () => {
    const { mem } = await open({ "config.json": "nope", "config.corrupt-1.json": "old", "config.corrupt-2.json": "older" });
    expect(Object.keys(mem.files()).sort()).toEqual(["config.corrupt-1.json", "config.corrupt-2.json", "config.corrupt-3.json", "config.json"]);
    expect(mem.files()["config.corrupt-1.json"]).toBe("old");
  });

  test("US-002-AC5: a version 1 fixture is migrated forward and keeps every value that still exists", async () => {
    const raw = JSON.parse(fixture("v1.json"));
    const { mem, store } = await open({ "config.json": fixture("v1.json") });
    const c = store.getState().config;
    expect(c.configVersion).toBeGreaterThan(raw.configVersion);
    // The whole list is kept; version 5 adds the Mawlid menu after it (US-058), version 6 the website's qasidahs (US-061).
    expect(c.resources.children.slice(0, -2)).toEqual(raw.resources.children);
    expect(c.resources.children.slice(-2).map((n) => n.id)).toEqual([MAWLID_MENU_ID, QASIDAH_LIST_ID]);
    expect(c.idle.screen).toBe("relite");
    expect(c.text.defaultZoom).toBe(200);
    expect(c.quran.textMode).toBe("ar");
    expect(c.quran.lastJuz).toBe(12);
    expect(c.display.target).toBe("Fixture Monitor 2");
    expect((c as Record<string, unknown>).legacyNote).toBe(raw.legacyNote);
    // A value whose shape changed since version 1 keeps its meaning.
    expect(c.quran.bookmark).toEqual({ surah: 18, ayah: 10 });
    // Keys added after version 1 get their defaults.
    expect(c.updates.checkOnStart).toBe(true);
    expect(c.display.fallbackWindow).toBe(true);
    // The migrated file is what was written.
    expect(JSON.parse(mem.files()["config.json"])).toEqual(c);
    expect(store.getState().notice).toBeNull();
  });

  test("US-002-AC5: a version 1 bookmark that cannot be read becomes none instead of crashing", async () => {
    const raw = JSON.parse(fixture("v1.json"));
    raw.quran.bookmark = "garbage";
    const { store } = await open({ "config.json": JSON.stringify(raw) });
    expect(store.getState().config.quran.bookmark).toBeNull();
  });

  test("US-002-AC6: a config with a higher configVersion is not overwritten, starts read-only and shows the message", async () => {
    const newer = fixture("newer.json");
    const { mem, store } = await open({ "config.json": newer });
    expect(store.getState().readOnly).toBe(true);
    expect(store.getState().notice).toBe("CONFIG-NEWER");
    expect(store.getState().noticeMessage).toBe("Settings were made by a newer version. Code CONFIG-NEWER.");
    expect(mem.mutations).not.toContain("configSave");
    expect(mem.files()["config.json"]).toBe(newer);
    // Edits are refused and change nothing.
    const result = await store.update((c) => {
      c.idle.screen = "btb";
    });
    expect(result.ok).toBe(false);
    expect(store.getState().config.idle.screen).not.toBe("btb");
    expect(mem.mutations).not.toContain("configSave");
    expect(mem.files()["config.json"]).toBe(newer);
  });

  test("US-002-AC6: even a direct save past the guard is refused by the bridge when the file on disk is newer", async () => {
    const newer = fixture("newer.json");
    const { mem } = await open({ "config.json": newer });
    await expect(mem.host.configSave("{\"configVersion\":3}", 3)).rejects.toThrow(/CONFIG-NEWER/);
    expect(mem.files()["config.json"]).toBe(newer);
  });

  test("US-002-AC7: unknown keys in the file are preserved on save", async () => {
    const { mem, store } = await open({ "config.json": fixture("unknown-keys.json") });
    await store.update((c) => {
      c.idle.screen = "btb";
    });
    const saved = JSON.parse(mem.files()["config.json"]);
    const original = JSON.parse(fixture("unknown-keys.json"));
    expect(saved.futureFeature).toEqual(original.futureFeature);
    expect(saved.display.futureOption).toBe("keep me");
    expect(saved.resources.children[0].futureNodeField).toBe(42);
    expect(saved.idle.screen).toBe("btb");
  });
});

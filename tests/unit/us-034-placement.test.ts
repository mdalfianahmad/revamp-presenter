import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { monitorIds } from "../../src/displays/monitors";
import { place, windowSpecFor } from "../../src/displays/placement";
import type { Monitor, PlacementInput } from "../../src/displays/types";

const mon = (name: string, x: number, primary = false, size: [number, number] = [1920, 1080]): Monitor => ({
  name,
  x,
  y: 0,
  width: size[0],
  height: size[1],
  scale: 1,
  primary,
});

const deepFreeze = <T,>(v: T): T => {
  if (typeof v === "object" && v !== null) {
    Object.values(v).forEach(deepFreeze);
    Object.freeze(v);
  }
  return v;
};

const input = (over: Partial<PlacementInput> & Pick<PlacementInput, "monitors">): PlacementInput => ({
  hostIndex: 0,
  target: "auto",
  fallbackWindow: true,
  ...over,
});

const LAPTOP = mon("Built-in", 0, true, [1440, 900]);
const PROJECTOR = mon("Projector", 1440);
const TV = mon("Hall TV", 3360);

describe("US-034-AC1: placement is a pure function returning fullscreen on a monitor, fallback window, or none", () => {
  test("US-034-AC1: it returns the three outcomes from plain data, with no window and no bridge", () => {
    const fullscreen = place(input({ monitors: [LAPTOP, PROJECTOR] }));
    expect(fullscreen.kind).toBe("fullscreen");
    expect(place(input({ monitors: [LAPTOP], fallbackWindow: true }))).toEqual({ kind: "fallback" });
    expect(place(input({ monitors: [LAPTOP], fallbackWindow: false }))).toEqual({ kind: "none" });
  });

  test("US-034-AC1: it does not change its input and gives the same answer for the same input", () => {
    const frozen = deepFreeze(input({ monitors: [LAPTOP, PROJECTOR, TV], hostIndex: 0 }));
    const first = place(frozen);
    expect(place(frozen)).toEqual(first);
    expect(frozen.monitors).toHaveLength(3);
  });

  test("US-034-AC1: the placement module imports nothing from the bridge, the platform or a window API", () => {
    const source = readFileSync("src/displays/placement.ts", "utf8");
    const imports = source.split("\n").filter((l) => /^\s*import\b/.test(l));
    expect(imports.every((l) => /from "\.\/(types|monitors|limits|strings)"/.test(l))).toBe(true);
    expect(source).not.toMatch(/@tauri-apps|platform|window\./);
  });

  test("US-034-AC1: no monitors at all is treated like one monitor: fallback window or none", () => {
    expect(place(input({ monitors: [], hostIndex: null, fallbackWindow: true }))).toEqual({ kind: "fallback" });
    expect(place(input({ monitors: [], hostIndex: null, fallbackWindow: false }))).toEqual({ kind: "none" });
  });
});

describe("US-034-AC2: with target auto, the audience goes to a monitor that does not hold the host window", () => {
  test("US-034-AC2: two monitors: the one not holding the host window, whichever holds it", () => {
    const a = place(input({ monitors: [LAPTOP, PROJECTOR], hostIndex: 0 }));
    expect(a).toMatchObject({ kind: "fullscreen", monitorId: "Projector" });
    const b = place(input({ monitors: [LAPTOP, PROJECTOR], hostIndex: 1 }));
    expect(b).toMatchObject({ kind: "fullscreen", monitorId: "Built-in" });
  });

  test("US-034-AC2: three monitors: the first that is neither primary nor holding the host window", () => {
    const m = [LAPTOP, PROJECTOR, TV];
    expect(place(input({ monitors: m, hostIndex: 0 }))).toMatchObject({ monitorId: "Projector" });
    expect(place(input({ monitors: m, hostIndex: 1 }))).toMatchObject({ monitorId: "Hall TV" });
    expect(place(input({ monitors: m, hostIndex: 2 }))).toMatchObject({ monitorId: "Projector" });
    // The primary is not the first entry.
    const moved = [mon("A", 0), mon("B", 1920, true), mon("C", 3840)];
    expect(place(input({ monitors: moved, hostIndex: 1 }))).toMatchObject({ monitorId: "A" });
    expect(place(input({ monitors: moved, hostIndex: 0 }))).toMatchObject({ monitorId: "C" });
  });

  test("US-034-AC2: the chosen monitor's geometry travels with the placement", () => {
    expect(place(input({ monitors: [LAPTOP, PROJECTOR] }))).toEqual({ kind: "fullscreen", monitorId: "Projector", monitor: PROJECTOR });
  });

  test("US-034-AC2: when the host monitor is not known it is taken to be the primary, never the audience monitor", () => {
    const r = place(input({ monitors: [LAPTOP, PROJECTOR], hostIndex: null }));
    expect(r).toMatchObject({ kind: "fullscreen", monitorId: "Projector" });
  });
});

describe("US-034-AC3: display.target naming a connected monitor wins; an unknown name behaves as auto", () => {
  test("US-034-AC3: the named monitor is chosen even if it is primary", () => {
    // The host window is on the projector; the primary holds nothing.
    const r = place(input({ monitors: [LAPTOP, PROJECTOR], hostIndex: 1, target: "Built-in" }));
    expect(r).toMatchObject({ kind: "fullscreen", monitorId: "Built-in" });
    expect(r.kind === "fullscreen" && r.monitor.primary).toBe(true);
  });

  test("US-034-AC3: the named monitor beats the auto choice", () => {
    const m = [LAPTOP, PROJECTOR, TV];
    expect(place(input({ monitors: m, hostIndex: 0, target: "Hall TV" }))).toMatchObject({ monitorId: "Hall TV" });
  });

  test("US-034-AC3: a name that is not connected behaves exactly as auto", () => {
    const m = [LAPTOP, PROJECTOR, TV];
    for (const hostIndex of [0, 1, 2]) {
      expect(place(input({ monitors: m, hostIndex, target: "Old projector" }))).toEqual(place(input({ monitors: m, hostIndex, target: "auto" })));
    }
    expect(place(input({ monitors: [LAPTOP], target: "Old projector" }))).toEqual({ kind: "fallback" });
  });

  test("US-034-AC3: the match is exact: no case folding, no trimming", () => {
    const m = [LAPTOP, PROJECTOR, TV];
    expect(place(input({ monitors: m, hostIndex: 0, target: "hall tv" }))).toMatchObject({ monitorId: "Projector" });
    expect(place(input({ monitors: m, hostIndex: 0, target: "Hall TV " }))).toMatchObject({ monitorId: "Projector" });
  });

  test("US-034-AC3: two monitors with one name are told apart by position; the name alone is then not a monitor", () => {
    const twin1 = mon("DELL U2720Q", 0, true);
    const twin2 = mon("DELL U2720Q", 1920);
    const ids = monitorIds([twin1, twin2]);
    expect(new Set(ids).size).toBe(2);
    expect(ids[0]).toContain("DELL U2720Q");
    expect(ids[0]).toContain("0,0");
    expect(ids[1]).toContain("1920,0");
    expect(place(input({ monitors: [twin1, twin2], hostIndex: 1, target: ids[0] }))).toMatchObject({ kind: "fullscreen", monitorId: ids[0], monitor: twin1 });
    expect(place(input({ monitors: [twin1, twin2], hostIndex: 0, target: ids[1] }))).toMatchObject({ monitorId: ids[1], monitor: twin2 });
    // The bare name no longer names one monitor: it behaves as auto.
    expect(place(input({ monitors: [twin1, twin2], hostIndex: 0, target: "DELL U2720Q" }))).toMatchObject({ monitorId: ids[1] });
  });

  test("US-034-AC3: a unique name is the id as it is (no position added); a nameless monitor gets a stable id", () => {
    expect(monitorIds([LAPTOP, PROJECTOR])).toEqual(["Built-in", "Projector"]);
    const nameless = monitorIds([mon("", 0, true), mon("", 1920)]);
    expect(new Set(nameless).size).toBe(2);
    expect(nameless.every((id) => id.length > 0)).toBe(true);
  });
});

describe("US-034-AC4: the audience window is borderless and never fullscreen on the host's monitor", () => {
  test("US-034-AC4: the fullscreen window spec is borderless and carries the monitor's position and size", () => {
    const spec = windowSpecFor(place(input({ monitors: [LAPTOP, PROJECTOR] })));
    expect(spec).toEqual({ kind: "fullscreen", monitor: { x: 1440, y: 0, width: 1920, height: 1080, scale: 1 }, decorations: false });
  });

  test("US-034-AC4: for every list of 0 to 4 monitors, every host monitor, every target and both fallback options, fullscreen is never on the host monitor", () => {
    let fullscreens = 0;
    for (let count = 0; count <= 4; count++) {
      const monitors = Array.from({ length: count }, (_, i) => mon(`M${i}`, i * 1920, i === 0));
      const ids = monitorIds(monitors);
      const hosts: (number | null)[] = [null, ...monitors.map((_, i) => i)];
      for (const hostIndex of hosts) {
        for (const target of ["auto", "ghost", ...ids]) {
          for (const fallbackWindow of [true, false]) {
            const r = place({ monitors, hostIndex, target, fallbackWindow });
            if (r.kind !== "fullscreen") continue;
            fullscreens++;
            const heldByHost = hostIndex ?? monitors.findIndex((m) => m.primary);
            expect(monitors.indexOf(r.monitor)).not.toBe(heldByHost);
            const spec = windowSpecFor(r);
            expect(spec.kind === "fullscreen" && spec.decorations).toBe(false);
          }
        }
      }
    }
    expect(fullscreens).toBeGreaterThan(100);
  });

  test("US-034-AC4: a target that names the host's own monitor is not honoured as fullscreen there; it behaves as auto", () => {
    const m = [LAPTOP, PROJECTOR];
    expect(place(input({ monitors: m, hostIndex: 0, target: "Built-in" }))).toMatchObject({ monitorId: "Projector" });
    expect(place(input({ monitors: [LAPTOP], hostIndex: 0, target: "Built-in" }))).toEqual({ kind: "fallback" });
    expect(place(input({ monitors: [LAPTOP], hostIndex: 0, target: "Built-in", fallbackWindow: false }))).toEqual({ kind: "none" });
  });

  test("US-034-AC4: with only the host's monitor there is no fullscreen placement at all", () => {
    expect(place(input({ monitors: [PROJECTOR], hostIndex: 0 })).kind).not.toBe("fullscreen");
  });
});

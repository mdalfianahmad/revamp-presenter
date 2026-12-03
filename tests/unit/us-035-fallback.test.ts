import { describe, expect, test } from "vitest";
import { place, windowSpecFor } from "../../src/displays/placement";
import { FALLBACK_WINDOW } from "../../src/displays/limits";
import { LAPTOP, PROJECTOR, report, rig } from "./helpers/displays";

const FALLBACK_SPEC = { kind: "fallback", title: "Revamp Presenter: Audience", width: 1280, height: 720, resizable: true, decorations: true };

describe("US-035-AC1: one monitor and the option on gives a normal resizable window titled Revamp Presenter: Audience, 1280x720", () => {
  test("US-035-AC1: placement returns fallback window and its spec is a normal resizable window with that title and size", () => {
    expect(place({ monitors: [LAPTOP], hostIndex: 0, target: "auto", fallbackWindow: true })).toEqual({ kind: "fallback" });
    expect(windowSpecFor({ kind: "fallback" })).toEqual(FALLBACK_SPEC);
    expect(FALLBACK_WINDOW).toEqual({ width: 1280, height: 720 });
  });

  test("US-035-AC1: the controller opens exactly that one window through the bridge", async () => {
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: true });
    await r.controller.start();
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    expect(r.placements).toEqual([{ kind: "fallback" }]);
  });
});

describe("US-035-AC2: one monitor and the option off gives none", () => {
  test("US-035-AC2: placement returns none and no audience window exists", async () => {
    expect(place({ monitors: [LAPTOP], hostIndex: 0, target: "auto", fallbackWindow: false })).toEqual({ kind: "none" });
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: false });
    await r.controller.start();
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(r.placements).toEqual([{ kind: "none" }]);
  });

  test("US-035-AC2: turning the option on opens the window and turning it off closes it, with no restart", async () => {
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: false });
    await r.controller.start();
    await r.controller.setConfig({ target: "auto", fallbackWindow: true });
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    await r.controller.setConfig({ target: "auto", fallbackWindow: false });
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(r.placements.map((p) => p.kind)).toEqual(["none", "fallback", "none"]);
  });

  test("US-035-AC2: the same config set again does not re-run placement or touch the window", async () => {
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: false });
    await r.controller.start();
    const before = [r.places.length, r.mem.audienceApplied().length];
    await r.controller.setConfig({ target: "auto", fallbackWindow: false });
    expect([r.places.length, r.mem.audienceApplied().length]).toEqual(before);
  });
});

describe("US-035-AC3: only a user closing the fallback window acts as Stop", () => {
  test("US-035-AC3: the person closing the fallback window asks for Stop once", async () => {
    const r = rig(report([LAPTOP]));
    await r.controller.start();
    expect(r.mem.closeAudienceByUser()).toBe(true);
    expect(r.stops.count).toBe(1);
    expect(r.mem.audienceWindows()).toEqual([]);
  });

  test("US-035-AC3: the app closing or changing the window (placement changed) is not Stop", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start(); // fullscreen on the projector
    r.mem.setMonitors(report([LAPTOP])); // unplug: fullscreen -> fallback
    await r.controller.poll();
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    r.mem.setMonitors(report([LAPTOP, PROJECTOR])); // plug: fallback -> fullscreen
    await r.controller.poll();
    await r.controller.setConfig({ target: "auto", fallbackWindow: false });
    r.mem.setMonitors(report([LAPTOP])); // unplug with the option off: the window is closed by the app
    await r.controller.poll();
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(r.stops.count).toBe(0);
  });

  test("US-035-AC3: closing the borderless fullscreen window is not Stop, and the next poll puts it back", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    expect(r.mem.closeAudienceByUser()).toBe(true);
    expect(r.stops.count).toBe(0);
    expect(r.mem.audienceWindows()).toEqual([]);
    r.clock.advance(2000);
    await r.controller.settled();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fullscreen"]);
  });

  test("US-035-AC3: after the person closed the fallback window, polling does not reopen it; asking for the window does", async () => {
    const r = rig(report([LAPTOP]));
    await r.controller.start();
    r.mem.closeAudienceByUser();
    r.clock.advance(6000);
    await r.controller.settled();
    expect(r.mem.audienceWindows()).toEqual([]);
    await r.controller.ensureWindow();
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    // Asking again while it is open changes nothing.
    const applies = r.mem.audienceApplied().length;
    await r.controller.ensureWindow();
    expect(r.mem.audienceApplied().length).toBe(applies);
  });

  test("US-035-AC3: with no window at all (none), ensureWindow opens nothing", async () => {
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: false });
    await r.controller.start();
    await r.controller.ensureWindow();
    expect(r.mem.audienceWindows()).toEqual([]);
  });

  test("US-035-AC3: after the controller is stopped a user close is ignored", async () => {
    const r = rig(report([LAPTOP]));
    await r.controller.start();
    r.controller.stop();
    r.mem.closeAudienceByUser();
    expect(r.stops.count).toBe(0);
  });
});

describe("US-035-AC4: the fallback window shows exactly what the fullscreen audience window would", () => {
  test("US-035-AC4: both window kinds are the same audience page: a spec has geometry and frame fields only, no content or address", () => {
    const fullscreen = windowSpecFor({ kind: "fullscreen", monitorId: "P", monitor: PROJECTOR });
    const fallback = windowSpecFor({ kind: "fallback" });
    const allowed = new Set(["kind", "monitor", "decorations", "title", "width", "height", "resizable"]);
    for (const spec of [fullscreen, fallback]) {
      expect(Object.keys(spec).every((k) => allowed.has(k))).toBe(true);
    }
  });

  test("US-035-AC4: a window of either kind gets its content from the one presenting channel, and moving between them changes none of it", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.mem.host.publishPresenting({ audience: "live", marker: "same state" });
    await r.controller.start();
    const inFullscreen = await r.mem.audience.requestPresenting();
    r.mem.setMonitors(report([LAPTOP]));
    await r.controller.poll();
    const inFallback = await r.mem.audience.requestPresenting();
    expect(inFallback).toEqual(inFullscreen);
    expect(r.mem.mutations.filter((m) => m === "publishPresenting")).toHaveLength(1);
  });
});

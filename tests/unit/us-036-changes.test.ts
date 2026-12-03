import { describe, expect, test } from "vitest";
import { MONITOR_POLL_MS } from "../../src/displays/limits";
import { place } from "../../src/displays/placement";
import type { MonitorReport } from "../../src/displays/types";
import { LAPTOP, PROJECTOR, TV, mon, report, rig } from "./helpers/displays";

describe("US-036-AC1: the monitor list is polled every 2 seconds and a change re-runs placement", () => {
  test("US-036-AC1: the poll interval is 2000 ms and is the one the controller registers", async () => {
    expect(MONITOR_POLL_MS).toBe(2000);
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    expect(r.clock.intervals()).toEqual([2000]);
  });

  test("US-036-AC1: nothing is read between polls; one read per 2 s", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    expect(r.mem.monitorReads()).toBe(1);
    r.clock.advance(1999);
    await r.controller.settled();
    expect(r.mem.monitorReads()).toBe(1);
    r.clock.advance(1);
    await r.controller.settled();
    expect(r.mem.monitorReads()).toBe(2);
    r.clock.advance(6000);
    await r.controller.settled();
    expect(r.mem.monitorReads()).toBe(5);
  });

  test("US-036-AC1: an unchanged list does not re-run placement or touch the window", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    r.clock.advance(10000);
    await r.controller.settled();
    expect(r.places).toHaveLength(1);
    expect(r.mem.audienceApplied()).toHaveLength(1);
  });

  test("US-036-AC1: a changed list re-runs placement once and applies the new placement", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    r.mem.setMonitors(report([LAPTOP, TV]));
    r.clock.advance(2000);
    await r.controller.settled();
    expect(r.places).toHaveLength(2);
    expect(r.mem.audienceWindows()).toEqual([{ kind: "fullscreen", monitor: { x: 3360, y: 0, width: 1920, height: 1080, scale: 1 }, decorations: false }]);
  });

  test("US-036-AC1: a change that leaves the placement as it was re-runs placement but does not touch the window", async () => {
    const r = rig(report([LAPTOP, PROJECTOR, TV]));
    await r.controller.start(); // the projector (first non-primary)
    r.mem.setMonitors(report([LAPTOP, PROJECTOR])); // the TV is unplugged
    r.clock.advance(2000);
    await r.controller.settled();
    expect(r.places).toHaveLength(2);
    expect(r.mem.audienceApplied()).toHaveLength(1);
  });

  test("US-036-AC1: which monitor holds the host window is part of the list: moving the host window re-runs placement", async () => {
    const r = rig(report([LAPTOP, PROJECTOR], 0));
    await r.controller.start();
    r.mem.setMonitors(report([LAPTOP, PROJECTOR], 1));
    r.clock.advance(2000);
    await r.controller.settled();
    expect(r.placements.map((p) => (p.kind === "fullscreen" ? p.monitorId : p.kind))).toEqual(["Projector", "Built-in"]);
  });

  test("US-036-AC1: a read that fails is reported, the window is left alone, and the next poll tries again", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    const real = r.mem.host.listMonitors;
    let fail = true;
    const flaky = { ...r.mem.host, listMonitors: () => (fail ? Promise.reject(new Error("MONITORS-READ: boom")) : real()) };
    const { createDisplayController } = await import("../../src/displays/controller");
    const errors: unknown[] = [];
    const c = createDisplayController({ bridge: flaky, scheduler: r.clock.scheduler, config: { target: "auto", fallbackWindow: true }, onError: (e) => errors.push(e) });
    await c.start();
    expect(errors).toHaveLength(1);
    expect(r.mem.audienceApplied()).toHaveLength(1);
    fail = false;
    r.clock.advance(2000);
    await c.settled();
    expect(c.placement()?.kind).toBe("fullscreen");
    c.stop();
  });

  test("US-036-AC1: a window change that fails is reported and retried at the next poll", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    let fail = true;
    const { createDisplayController } = await import("../../src/displays/controller");
    const errors: unknown[] = [];
    const c = createDisplayController({
      bridge: { ...r.mem.host, audienceApply: (spec) => (fail ? Promise.reject(new Error("boom")) : r.mem.host.audienceApply(spec)) },
      scheduler: r.clock.scheduler,
      config: { target: "auto", fallbackWindow: true },
      onError: (e) => errors.push(e),
    });
    await c.start();
    expect(errors).toHaveLength(1);
    expect(r.mem.audienceWindows()).toEqual([]);
    fail = false;
    r.clock.advance(2000);
    await c.settled();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fullscreen"]);
    c.stop();
  });
});

describe("US-036-AC2: the audience monitor disappears while live", () => {
  test("US-036-AC2: placement moves to fallback window when the option is on, and to none when it is off", async () => {
    const on = rig(report([LAPTOP, PROJECTOR]), { target: "auto", fallbackWindow: true });
    await on.controller.start();
    on.mem.setMonitors(report([LAPTOP]));
    await on.controller.poll();
    expect(on.placements.map((p) => p.kind)).toEqual(["fullscreen", "fallback"]);
    expect(on.mem.audienceWindows().map((w) => w.kind)).toEqual(["fallback"]);

    const off = rig(report([LAPTOP, PROJECTOR]), { target: "auto", fallbackWindow: false });
    await off.controller.start();
    off.mem.setMonitors(report([LAPTOP]));
    await off.controller.poll();
    expect(off.placements.map((p) => p.kind)).toEqual(["fullscreen", "none"]);
    expect(off.mem.audienceWindows()).toEqual([]);
  });

  test("US-036-AC2: moving the window publishes nothing and asks for no Stop: the controller never changes presenting state", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    const live = { audience: "live", live: { kind: "slides", title: "t", payload: { index: 2 } }, keyboard: "on", idleScreen: "revamp" };
    await r.mem.host.publishPresenting(live);
    const mutationsBefore = r.mem.mutations.filter((m) => m !== "audienceApply");
    await r.controller.start();
    r.mem.setMonitors(report([LAPTOP]));
    await r.controller.poll();
    r.mem.setMonitors(report([LAPTOP, PROJECTOR]));
    await r.controller.poll();
    r.mem.setMonitors(report([LAPTOP]));
    await r.controller.poll();
    expect(r.mem.snapshot()).toEqual(live);
    expect(r.mem.mutations.filter((m) => m !== "audienceApply")).toEqual(mutationsBefore);
    expect(r.stops.count).toBe(0);
  });

  test("US-036-AC2: unplugging is not a user close; closing the fallback window afterwards is", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]));
    await r.controller.start();
    r.mem.setMonitors(report([LAPTOP]));
    await r.controller.poll();
    expect(r.stops.count).toBe(0);
    r.mem.closeAudienceByUser();
    expect(r.stops.count).toBe(1);
  });
});

describe("US-036-AC3: a monitor appears while live", () => {
  test("US-036-AC3: the one audience window moves to the new monitor, fullscreen and borderless, and presenting state is untouched", async () => {
    const r = rig(report([LAPTOP]));
    const live = { audience: "live", live: { kind: "slides", title: "t", payload: { index: 4 } }, keyboard: "on", idleScreen: "revamp" };
    await r.mem.host.publishPresenting(live);
    await r.controller.start();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fallback"]);
    r.mem.setMonitors(report([LAPTOP, PROJECTOR]));
    r.clock.advance(2000);
    await r.controller.settled();
    expect(r.mem.audienceWindows()).toEqual([{ kind: "fullscreen", monitor: { x: 1440, y: 0, width: 1920, height: 1080, scale: 1 }, decorations: false }]);
    expect(r.mem.snapshot()).toEqual(live);
    // A page created now would ask the channel and get the same content at the same page.
    expect(await r.mem.audience.requestPresenting()).toEqual(live);
  });

  test("US-036-AC3: with the option off (no window at all) a plugged monitor creates the window", async () => {
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: false });
    await r.controller.start();
    expect(r.mem.audienceWindows()).toEqual([]);
    r.mem.setMonitors(report([LAPTOP, PROJECTOR]));
    await r.controller.poll();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fullscreen"]);
  });
});

describe("US-036-AC4: 20 plug and unplug changes in 10 seconds end with one audience window and the right placement", () => {
  const LISTS: MonitorReport[] = [
    report([LAPTOP]),
    report([LAPTOP, PROJECTOR]),
    report([LAPTOP]),
    report([LAPTOP, PROJECTOR, TV]),
    report([LAPTOP, TV]),
    report([mon("Built-in", 0, true, [1440, 900]), mon("Hall TV", 1440)], 0),
  ];

  test("US-036-AC4: 20 changes 500 ms apart, with the 2 s poll running: never two windows, final placement is the correct one", async () => {
    const r = rig(report([LAPTOP]));
    await r.controller.start();
    let last = LISTS[0];
    for (let i = 1; i <= 20; i++) {
      last = LISTS[(i * 5) % LISTS.length]; // a fixed, uneven walk through the lists
      r.mem.setMonitors(last);
      r.clock.advance(500);
      await r.controller.settled();
      expect(r.mem.audienceWindows().length).toBeLessThanOrEqual(1);
    }
    // Let the poll catch up with the last change.
    r.clock.advance(2000);
    await r.controller.settled();
    const expected = place({ monitors: last.monitors, hostIndex: last.hostIndex, target: "auto", fallbackWindow: true });
    expect(r.controller.placement()).toEqual(expected);
    expect(r.mem.audienceWindows()).toHaveLength(1);
    expect(r.mem.audienceWindows()[0].kind).toBe(expected.kind);
    expect(r.errors).toEqual([]);
    expect(r.stops.count).toBe(0);
  });

  test("US-036-AC4: 20 polls started back to back while the window changes are slow never overlap, and end in the right placement", async () => {
    const r = rig(report([LAPTOP]), { target: "auto", fallbackWindow: true }, { audienceApplyDelayMs: 3 });
    await r.controller.start();
    let last = LISTS[0];
    for (let i = 1; i <= 20; i++) {
      last = LISTS[(i * 5) % LISTS.length];
      r.mem.setMonitors(last);
      void r.controller.poll();
    }
    await r.controller.settled();
    expect(r.mem.audienceMaxOverlap()).toBe(1);
    const expected = place({ monitors: last.monitors, hostIndex: last.hostIndex, target: "auto", fallbackWindow: true });
    expect(r.controller.placement()).toEqual(expected);
    expect(r.mem.audienceWindows()).toHaveLength(1);
  });

  test("US-036-AC4: changes that end with one monitor and the option off end with no window, and the final placement says none", async () => {
    const r = rig(report([LAPTOP, PROJECTOR]), { target: "auto", fallbackWindow: false });
    await r.controller.start();
    for (let i = 0; i < 20; i++) {
      r.mem.setMonitors(i % 2 === 0 ? report([LAPTOP]) : report([LAPTOP, PROJECTOR]));
      await r.controller.poll();
    }
    // 20 changes: the last one (i = 19) plugged the projector back; one more unplug ends it.
    r.mem.setMonitors(report([LAPTOP]));
    await r.controller.poll();
    expect(r.controller.placement()).toEqual({ kind: "none" });
    expect(r.mem.audienceWindows()).toEqual([]);
  });
});

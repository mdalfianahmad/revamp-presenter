// Test helpers for the displays area: monitors, a fake scheduler, a controller on the memory bridge.
import { createDisplayController, type DisplayConfig, type DisplayController } from "../../../src/displays/controller";
import type { Scheduler } from "../../../src/displays/scheduler";
import type { Monitor, MonitorReport, Placement, PlacementInput } from "../../../src/displays/types";
import { createMemoryBridge, type MemoryBridge, type MemoryOptions } from "../../../src/platform/memory";

export const mon = (name: string, x: number, primary = false, size: [number, number] = [1920, 1080]): Monitor => ({
  name,
  x,
  y: 0,
  width: size[0],
  height: size[1],
  scale: 1,
  primary,
});

export const LAPTOP = mon("Built-in", 0, true, [1440, 900]);
export const PROJECTOR = mon("Projector", 1440);
export const TV = mon("Hall TV", 3360);

export const report = (monitors: Monitor[], hostIndex: number | null = 0): MonitorReport => ({ monitors, hostIndex });

/** A scheduler that only fires when the test says time has passed. */
export function fakeScheduler() {
  const jobs: { ms: number; fn: () => void; next: number; live: boolean }[] = [];
  let now = 0;
  const scheduler: Scheduler = {
    every(ms, fn) {
      const job = { ms, fn, next: now + ms, live: true };
      jobs.push(job);
      return () => {
        job.live = false;
      };
    },
  };
  return {
    scheduler,
    /** Move time forward by `ms`, firing every job whose turn comes. */
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = jobs.filter((j) => j.live && j.next <= end).sort((a, b) => a.next - b.next)[0];
        if (!due) break;
        now = due.next;
        due.next += due.ms;
        due.fn();
      }
      now = end;
    },
    intervals: () => jobs.filter((j) => j.live).map((j) => j.ms),
  };
}

export interface Rig {
  mem: MemoryBridge;
  controller: DisplayController;
  clock: ReturnType<typeof fakeScheduler>;
  placements: Placement[];
  places: PlacementInput[];
  stops: { count: number };
  errors: unknown[];
}

export function rig(
  monitors: MonitorReport,
  config: DisplayConfig = { target: "auto", fallbackWindow: true },
  options: Omit<MemoryOptions, "monitors"> = {},
): Rig {
  const mem = createMemoryBridge(null, { ...options, monitors });
  const clock = fakeScheduler();
  const placements: Placement[] = [];
  const places: PlacementInput[] = [];
  const stops = { count: 0 };
  const errors: unknown[] = [];
  const controller = createDisplayController({
    bridge: mem.host,
    scheduler: clock.scheduler,
    config,
    place: (input) => {
      places.push(structuredClone(input));
      return realPlace(input);
    },
    onPlacement: (p) => placements.push(p),
    onFallbackClosedByUser: () => {
      stops.count++;
    },
    onError: (e) => errors.push(e),
  });
  return { mem, controller, clock, placements, places, stops, errors };
}

import { place as realPlace } from "../../../src/displays/placement";

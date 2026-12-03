/**
 * The audience window controller (PRD G): reads the monitor list every 2 seconds, re-runs the
 * pure placement function when anything it depends on changed, and carries the result out through
 * the bridge.
 *
 * Rules this file keeps:
 * - It never touches presenting state. It reports a placement (`onPlacement`) and one event: the
 *   person closed the fallback window (`onFallbackClosedByUser`, which the host turns into Stop,
 *   US-035-AC3). Unplugging a display is only a placement change (US-036-AC2).
 * - A window the app closes or moves is not a user close: the bridge reports only the person's
 *   close, and only a close of the fallback window is passed on as Stop.
 * - One window change at a time. Every read and every change goes through one queue, so 20 changes
 *   in a row cannot overlap and leave two audience windows (US-036-AC4).
 */
import type { HostBridge } from "../platform/bridge";
import { MONITOR_POLL_MS } from "./limits";
import { place as realPlace, windowSpecFor } from "./placement";
import type { Scheduler } from "./scheduler";
import type { MonitorReport, Placement, PlacementInput } from "./types";

/** The two config values placement reads. */
export interface DisplayConfig {
  target: string;
  fallbackWindow: boolean;
}

export interface ControllerDeps {
  bridge: Pick<HostBridge, "listMonitors" | "audienceApply" | "onAudienceClosedByUser">;
  scheduler: Scheduler;
  config: DisplayConfig;
  /** The placement function (tests count its calls). */
  place?: (input: PlacementInput) => Placement;
  /** Called whenever the placement changes, the first one included. */
  onPlacement?: (placement: Placement) => void;
  /** The person closed the fallback window. */
  onFallbackClosedByUser?: () => void;
  /** A monitor read or a window change failed. The controller retries at the next poll. */
  onError?: (error: unknown) => void;
}

export interface DisplayController {
  /** Place once, then poll every `MONITOR_POLL_MS`. */
  start(): Promise<void>;
  stop(): void;
  /** Read the monitors now; re-run placement if anything changed. */
  poll(): Promise<void>;
  /** Display settings changed (`display.target`, `display.fallbackWindow`). */
  setConfig(config: DisplayConfig): Promise<void>;
  /** Open the fallback window if the person closed it and something is being sent to it. */
  ensureWindow(): Promise<void>;
  /** The placement last applied, or null before the first. */
  placement(): Placement | null;
  /** Resolves when everything queued so far is done. */
  settled(): Promise<void>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function createDisplayController(deps: ControllerDeps): DisplayController {
  const { bridge, scheduler } = deps;
  const place = deps.place ?? realPlace;
  let config = deps.config;
  let queue: Promise<unknown> = Promise.resolve();
  let stopPolling: (() => void) | null = null;
  let unlisten: (() => void) | null = null;
  /** Set by `stop`; a stopped controller does nothing more and cannot be started again. */
  let dead = false;

  let applied: Placement | null = null;
  /** The audience window exists as far as the controller knows. */
  let windowOpen = false;
  /** What the last placement was computed from; equal inputs are not placed again. */
  let lastInputs: string | null = null;
  /** A window that must be back at the next poll (the person closed the borderless one). */
  let reopen = false;
  let lastReport: MonitorReport | null = null;

  const fail = (e: unknown) => deps.onError?.(e);
  const enqueue = (job: () => Promise<void>): Promise<void> => {
    const run = queue.then(job).catch(fail);
    queue = run;
    return run;
  };

  async function apply(placement: Placement): Promise<void> {
    await bridge.audienceApply(windowSpecFor(placement));
    windowOpen = placement.kind !== "none";
  }

  /** Place from the latest monitor report and the config; carry it out if it differs. */
  async function replace(report: MonitorReport): Promise<void> {
    const inputs = JSON.stringify([report, config]);
    if (inputs === lastInputs && !reopen) return;
    lastInputs = inputs;
    const next = place({ monitors: report.monitors, hostIndex: report.hostIndex, target: config.target, fallbackWindow: config.fallbackWindow });
    const changed = !same(next, applied);
    if (!changed && !reopen) return;
    reopen = false;
    try {
      await apply(next);
    } catch (e) {
      lastInputs = null; // try again at the next poll
      throw e;
    }
    applied = next;
    if (changed) deps.onPlacement?.(next);
  }

  const read = async (): Promise<void> => {
    let report: MonitorReport;
    try {
      report = await bridge.listMonitors();
    } catch (e) {
      fail(e);
      return;
    }
    lastReport = report;
    await replace(report);
  };

  const onClosedByUser = () => {
    if (dead) return;
    windowOpen = false;
    if (applied?.kind === "fallback") deps.onFallbackClosedByUser?.();
    // A borderless window the person closed comes back at the next poll: the projector must show.
    else if (applied?.kind === "fullscreen") reopen = true;
  };

  return {
    async start() {
      if (dead) return;
      const off = await bridge.onAudienceClosedByUser(onClosedByUser);
      if (dead) {
        off();
        return;
      }
      unlisten = off;
      stopPolling = scheduler.every(MONITOR_POLL_MS, () => void this.poll());
      await enqueue(read);
    },
    stop() {
      dead = true;
      stopPolling?.();
      stopPolling = null;
      unlisten?.();
      unlisten = null;
    },
    poll() {
      return dead ? Promise.resolve() : enqueue(read);
    },
    setConfig(next) {
      if (same(next, config)) return Promise.resolve();
      config = next;
      return enqueue(async () => {
        if (lastReport) await replace(lastReport);
        else await read();
      });
    },
    ensureWindow() {
      return enqueue(async () => {
        if (windowOpen || !applied || applied.kind === "none") return;
        try {
          await apply(applied);
        } catch (e) {
          lastInputs = null;
          throw e;
        }
      });
    },
    placement: () => applied,
    settled: async () => {
      let pending: Promise<unknown>;
      do {
        pending = queue;
        await pending;
      } while (pending !== queue);
    },
  };
}

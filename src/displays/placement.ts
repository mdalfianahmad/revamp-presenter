/**
 * Where the audience window goes: a pure function of the monitor list, the monitor holding the
 * host window, `display.target` and `display.fallbackWindow` (US-034-AC1). No window call, no
 * bridge, no clock: everything that touches a window sits behind the bridge.
 */
import { FALLBACK_WINDOW, TARGET_AUTO } from "./limits";
import { monitorIds } from "./monitors";
import { DISPLAY_STRINGS } from "./strings";
import type { AudienceWindowSpec, Monitor, Placement, PlacementInput } from "./types";

/** Index of the monitor taken to hold the host window: the reported one, else the primary. */
function heldByHost(monitors: Monitor[], hostIndex: number | null): number {
  if (hostIndex !== null && hostIndex >= 0 && hostIndex < monitors.length) return hostIndex;
  return monitors.findIndex((m) => m.primary);
}

export function place({ monitors, hostIndex, target, fallbackWindow }: PlacementInput): Placement {
  const ids = monitorIds(monitors);
  const host = heldByHost(monitors, hostIndex);
  const fullscreenOn = (i: number): Placement => ({ kind: "fullscreen", monitorId: ids[i], monitor: monitors[i] });

  // A connected monitor named by `display.target` wins, even the primary (US-034-AC3), except the
  // one holding the host window: the audience is never fullscreen there (US-034-AC4), so that
  // target behaves as auto, like a name that is not connected.
  if (target !== TARGET_AUTO) {
    const named = ids.indexOf(target);
    if (named !== -1 && named !== host) return fullscreenOn(named);
  }

  // Auto (US-034-AC2): of the monitors not holding the host window, the first that is not the
  // primary; with two monitors that is simply the other one.
  const others = monitors.map((_, i) => i).filter((i) => i !== host);
  const auto = others.find((i) => !monitors[i].primary) ?? others[0];
  if (auto !== undefined) return fullscreenOn(auto);

  return fallbackWindow ? { kind: "fallback" } : { kind: "none" };
}

/**
 * How the audience window is built for a placement. The fallback window is a normal resizable
 * window (US-035-AC1); the fullscreen one is borderless (US-034-AC4). Both load the same audience
 * page, so the fallback shows exactly what the fullscreen window would (US-035-AC4).
 */
export function windowSpecFor(placement: Placement): AudienceWindowSpec {
  switch (placement.kind) {
    case "fullscreen": {
      const { x, y, width, height, scale } = placement.monitor;
      return { kind: "fullscreen", monitor: { x, y, width, height, scale }, decorations: false };
    }
    case "fallback":
      return { kind: "fallback", title: DISPLAY_STRINGS.fallbackTitle, ...FALLBACK_WINDOW, resizable: true, decorations: true };
    default:
      return { kind: "none" };
  }
}

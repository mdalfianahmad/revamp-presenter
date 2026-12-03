/**
 * Shared shapes of the displays area (PRD G). Plain data, no window calls.
 */

/** One connected monitor as the bridge reports it. Position and size are physical pixels. */
export interface Monitor {
  /** The OS name of the monitor ("" when the OS gives none). */
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  primary: boolean;
}

/** The monitor list and which entry holds the host window (null when that is not known). */
export interface MonitorReport {
  monitors: Monitor[];
  hostIndex: number | null;
}

/** What placement is given (US-034-AC1). */
export interface PlacementInput {
  monitors: Monitor[];
  /** Index into `monitors` of the monitor holding the host window, or null when unknown. */
  hostIndex: number | null;
  /** `display.target`: `auto` or a monitor id (see `monitorIds`). */
  target: string;
  /** `display.fallbackWindow`. */
  fallbackWindow: boolean;
}

/** Where the audience window goes (US-034-AC1). */
export type Placement =
  | { kind: "fullscreen"; monitorId: string; monitor: Monitor }
  | { kind: "fallback" }
  | { kind: "none" };

/** How the audience window is built for a placement. The bridge applies it as given. */
export type AudienceWindowSpec =
  | { kind: "fullscreen"; monitor: Pick<Monitor, "x" | "y" | "width" | "height" | "scale">; decorations: false }
  | { kind: "fallback"; title: string; width: number; height: number; resizable: true; decorations: true }
  | { kind: "none" };

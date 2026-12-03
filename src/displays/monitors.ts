import type { Monitor } from "./types";

/** Shown for a monitor the OS gives no name. */
const UNNAMED = "Display";

/**
 * The identity of each monitor, in list order: its name (PRD: monitor name). When two monitors
 * share a name, the position is added to each of them so they can be told apart
 * (NOTES.md, Decisions for Alfian). `display.target` stores one of these ids.
 */
export function monitorIds(monitors: Monitor[]): string[] {
  const names = monitors.map((m) => m.name || UNNAMED);
  return monitors.map((m, i) => {
    const shared = names.filter((n) => n === names[i]).length > 1;
    return shared ? `${names[i]} @ ${m.x},${m.y}` : names[i];
  });
}

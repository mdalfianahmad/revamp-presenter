import type { NavEntry } from "./model";

/** Attributes every view root carries, so tests and the shell can read the route name and params. */
export function viewAttrs(entry: NavEntry): Record<string, string> {
  const attrs: Record<string, string> = {
    "data-view": entry.view,
    "data-view-params": JSON.stringify(entry.params ?? null),
  };
  if (entry.nodeId) attrs["data-node-id"] = entry.nodeId;
  return attrs;
}

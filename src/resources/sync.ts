/**
 * Reads the website pages that lists in config follow, through the bridge, and updates those lists
 * (US-060 to US-063). A list follows a page when it has a `site` block; nothing here names a list.
 * Runs when a view with such a list opens, before "Prepare for offline", and from Settings, Website.
 * Each list is read by itself: one that fails, or whose page no longer looks as expected, stays as it
 * is and is logged as RESOURCES-SYNC, and the others are still updated.
 */
import { isMenu, type AppConfig, type MenuNode } from "../config/schema";
import type { ConfigStore } from "../config/store";
import { detailFromError } from "../log/errors";
import type { Logger } from "../log/report";
import { findNode, flattenTree } from "../nav/model";
import type { HostBridge } from "../platform/bridge";
import { mergeLibrary, pagesOf } from "./merge";
import { parseSite } from "./parse";

export interface SyncDeps {
  bridge: Pick<HostBridge, "fetchPage">;
  store: ConfigStore;
  logger: Logger;
}

/** What one read did to one list. The names are page labels: the new one for a renamed page. */
export interface ListResult {
  id: string;
  label: string;
  /** The sentence to show when the page could not be read, or null. */
  message: string | null;
  added: string[];
  renamed: string[];
  removed: string[];
}

export interface SyncResult {
  /** The first failure's sentence, or null. */
  message: string | null;
  lists: ListResult[];
}

type FollowedList = MenuNode & { site: NonNullable<MenuNode["site"]> };

const isFollowed = (n: unknown): n is FollowedList => isMenu(n as MenuNode) && !!(n as MenuNode).site;

function followed(config: AppConfig, id: string): FollowedList | null {
  const node = findNode(config.resources, id);
  return isFollowed(node ?? { type: "" }) ? (node as FollowedList) : null;
}

function changes(before: MenuNode, after: MenuNode): Pick<ListResult, "added" | "renamed" | "removed"> {
  const was = new Map(pagesOf(before).map((p) => [p.id, p.label]));
  const now = new Map(pagesOf(after).map((p) => [p.id, p.label]));
  return {
    added: [...now].filter(([id]) => !was.has(id)).map(([, label]) => label),
    renamed: [...now].filter(([id, label]) => was.has(id) && was.get(id) !== label).map(([, label]) => label),
    removed: [...was].filter(([id]) => !now.has(id)).map(([, label]) => label),
  };
}

async function readList({ bridge, store, logger }: SyncDeps, list: FollowedList): Promise<ListResult> {
  const result: ListResult = { id: list.id, label: list.label, message: null, added: [], renamed: [], removed: [] };
  const { url } = list.site;
  try {
    const answer = await bridge.fetchPage(url);
    if (answer.status < 200 || answer.status > 299) return { ...result, message: logger.report("RESOURCES-SYNC", { url, status: answer.status }) };
    // The list may have been edited during the read: merge into the one there is now.
    const now = followed(store.getState().config, list.id);
    if (!now) return result;
    const merged = mergeLibrary(now, parseSite(answer.body, now.site));
    if (merged.status === "refused") return { ...result, message: logger.report("RESOURCES-SYNC", { url, bytes: answer.body.length }) };
    if (JSON.stringify(merged.list) === JSON.stringify(now)) return result;
    const what = changes(now, merged.list);
    await store.update((draft) => {
      const target = followed(draft, list.id);
      if (target) Object.assign(target, merged.list);
    });
    return { ...result, ...what };
  } catch (e) {
    return { ...result, message: logger.report("RESOURCES-SYNC", { ...detailFromError(e), url }) };
  }
}

const running = new WeakMap<ConfigStore, Map<string, Promise<ListResult>>>();

/** One read at a time per list: a second caller waits for the first. */
function syncList(deps: SyncDeps, list: FollowedList): Promise<ListResult> {
  let reads = running.get(deps.store);
  if (!reads) running.set(deps.store, (reads = new Map()));
  let read = reads.get(list.id);
  if (!read) {
    read = readList(deps, list).finally(() => reads.delete(list.id));
    reads.set(list.id, read);
  }
  return read;
}

/** Update the followed lists at or below the node `within` (default: every one). */
export async function syncResources(deps: SyncDeps, within?: string): Promise<SyncResult> {
  const { config, readOnly } = deps.store.getState();
  const root = within === undefined ? config.resources : findNode(config.resources, within);
  if (readOnly || !root) return { message: null, lists: [] };
  const lists = await Promise.all(flattenTree(root).map((x) => x.node).filter(isFollowed).map((l) => syncList(deps, l)));
  return { message: lists.find((l) => l.message !== null)?.message ?? null, lists };
}

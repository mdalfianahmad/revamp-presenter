/**
 * Reads the website's library page through the bridge and updates the Resources list in config
 * (US-060). Runs when the Resources view opens and before "Prepare for offline". A read that fails, or
 * a page that no longer looks like the library, leaves the list as it is and is logged as
 * RESOURCES-SYNC.
 */
import { isMenu, type AppConfig, type MenuNode } from "../config/schema";
import { RESOURCES_LIST_ID } from "../config/seed";
import type { ConfigStore } from "../config/store";
import { detailFromError } from "../log/errors";
import type { Logger } from "../log/report";
import { findNode } from "../nav/model";
import type { HostBridge } from "../platform/bridge";
import { mergeLibrary } from "./merge";
import { parseLibrary } from "./parse";

export interface SyncDeps {
  bridge: Pick<HostBridge, "fetchPage">;
  store: ConfigStore;
  logger: Logger;
}

/** The sentence to show when the site could not be read, or null. */
export type SyncResult = { message: string | null };

const running = new WeakMap<ConfigStore, Promise<SyncResult>>();

function followed(config: AppConfig): MenuNode | null {
  const node = findNode(config.resources, RESOURCES_LIST_ID);
  return node && isMenu(node) && node.site ? node : null;
}

async function run({ bridge, store, logger }: SyncDeps): Promise<SyncResult> {
  const { config, readOnly } = store.getState();
  const url = followed(config)?.site?.url;
  if (!url || readOnly) return { message: null };
  try {
    const answer = await bridge.fetchPage(url);
    if (answer.status < 200 || answer.status > 299) return { message: logger.report("RESOURCES-SYNC", { url, status: answer.status }) };
    const page = parseLibrary(answer.body, url);
    // The list may have been edited during the read: merge into the one there is now.
    const now = followed(store.getState().config);
    if (!now) return { message: null };
    const result = mergeLibrary(now, page);
    if (result.status === "refused") return { message: logger.report("RESOURCES-SYNC", { url, bytes: answer.body.length }) };
    if (JSON.stringify(result.list) !== JSON.stringify(now)) {
      await store.update((draft) => void Object.assign(followed(draft)!, result.list));
    }
    return { message: null };
  } catch (e) {
    return { message: logger.report("RESOURCES-SYNC", { ...detailFromError(e), url }) };
  }
}

/** One read at a time per settings store: a second caller waits for the first. */
export function syncResources(deps: SyncDeps): Promise<SyncResult> {
  let p = running.get(deps.store);
  if (!p) {
    p = run(deps).finally(() => running.delete(deps.store));
    running.set(deps.store, p);
  }
  return p;
}

/**
 * The Resources view (session 19, Alfian's request of 5 December 2026), opened by the Resources rail
 * entry: the resource tree's Resources list (`RESOURCES_LIST_ID`), shown like the READ and NOR
 * itineraries, with its sections and subgroups as headings. Every item is a `page` node, so it opens
 * in the page view (slides or text, US-011-AC4), is sendable, cached and edited like any other page.
 *
 * A config saved before session 19 has no such list (config migrations keep stored values); the view
 * then says how to get it: Settings, Resource links, Restore default list (US-041-AC6).
 *
 * US-060: the saved list shows at once; opening the view reads the website, and what changed there
 * appears when the answer comes.
 */
import { useEffect, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../config/react";
import { isMenu } from "../config/schema";
import { RESOURCES_LIST_ID } from "../config/seed";
import { useLogger } from "../log/react";
import { syncResources } from "../resources/sync";
import { viewAttrs } from "./attrs";
import { List } from "./List";
import { findNode } from "./model";
import { useNav } from "./NavProvider";
import { NAV_STRINGS } from "./strings";
import "./nav.css";

export function ResourcesView() {
  const { config } = useConfigState();
  const nav = useNav();
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void syncResources({ bridge, store, logger }).then(({ message }) => live && setStale(message));
    return () => {
      live = false;
    };
  }, [bridge, store, logger]);
  const node = findNode(config.resources, RESOURCES_LIST_ID);
  if (!node || !isMenu(node)) {
    return (
      <section className="list" {...viewAttrs(nav.current)}>
        <p className="list__missing" data-resources-missing>
          {NAV_STRINGS.resourcesMissing}
        </p>
      </section>
    );
  }
  return <List node={node} hint={NAV_STRINGS.resourcesHint} note={stale} />;
}

/**
 * The Mawlid menu (US-058), opened by the Mawlid rail entry: the resource tree's Mawlid menu shown as
 * a hub, so its items are renamed and edited in Settings like any other.
 */
import { useConfigState } from "../config/react";
import { isMenu } from "../config/schema";
import { MAWLID_MENU_ID } from "../config/seed";
import { viewAttrs } from "./attrs";
import { Hub } from "./Hub";
import { findNode } from "./model";
import { useNav } from "./NavProvider";
import { NAV_STRINGS } from "./strings";
import "./nav.css";

export function MawlidView() {
  const { config } = useConfigState();
  const nav = useNav();
  const node = findNode(config.resources, MAWLID_MENU_ID);
  if (node && isMenu(node)) return <Hub node={node} />;
  return (
    <section className="list" {...viewAttrs(nav.current)}>
      <p className="list__missing" data-mawlid-missing>
        {NAV_STRINGS.mawlidMissing}
      </p>
    </section>
  );
}

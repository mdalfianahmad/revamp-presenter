import { useConfigState } from "../config/react";
import { viewAttrs } from "./attrs";
import { findNode, labelFor } from "./model";
import { useNav } from "./NavProvider";

/**
 * Stand-in for a content view that does not exist yet (page, quran, pdf, sunnah). It shows the
 * node label and exposes the route name and params. A later session registers a route with id
 * `view:<name>` in `src/app/routes.ts`; the outlet then renders that instead of this.
 */
export function Placeholder() {
  const { config } = useConfigState();
  const nav = useNav();
  const entry = nav.current;
  const node = entry.nodeId ? findNode(config.resources, entry.nodeId) : undefined;
  const url = node && typeof node.url === "string" ? node.url : undefined;
  return (
    <section className="placeholder" {...viewAttrs(entry)} {...(url ? { "data-node-url": url } : {})}>
      <h1>{labelFor(entry, config)}</h1>
    </section>
  );
}

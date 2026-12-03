import { useConfigState } from "../config/react";
import { labelFor } from "./model";
import { NAV_STRINGS } from "./strings";
import { useNav } from "./NavProvider";

/** The path of labels from Home to the current view (US-010-AC1). Labels come from config. */
export function Breadcrumb() {
  const { config } = useConfigState();
  const { state } = useNav();
  return (
    <nav aria-label={NAV_STRINGS.breadcrumbLabel} className="crumbs">
      <ol>
        {state.stack.map((entry, i) => (
          <li key={i} data-crumb aria-current={i === state.stack.length - 1 ? "page" : undefined}>
            {labelFor(entry, config)}
          </li>
        ))}
      </ol>
    </nav>
  );
}

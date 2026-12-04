import type { ComponentType } from "react";
import { findRoute } from "../routes";
import { Home } from "../../nav/Home";
import { Hub } from "../../nav/Hub";
import { List } from "../../nav/List";
import { Placeholder } from "../../nav/Placeholder";
import { useNav } from "../../nav/NavProvider";
import type { ViewName } from "../../nav/model";
import { SettingsScreen } from "../../settings/screen/SettingsScreen";
import { SlotOutlet } from "./slots";

const BUILT_IN: Partial<Record<ViewName, ComponentType>> = { home: Home, hub: Hub, list: List, settings: SettingsScreen };

/**
 * Shows the current view. A content view (page, quran, pdf, sunnah) is registered by the
 * session that builds it as a route with id `view:<name>` in `src/app/routes.ts`; until it
 * exists the placeholder shows the node label and the route params. The `livePanel` slot docks
 * to the right of the view (session 14).
 */
export function Outlet() {
  const { current } = useNav();
  const View = BUILT_IN[current.view] ?? findRoute(`view:${current.view}`)?.component ?? Placeholder;
  return (
    <div className="outlet">
      <div className="outlet__view">
        <View />
      </div>
      <SlotOutlet name="livePanel" />
    </div>
  );
}

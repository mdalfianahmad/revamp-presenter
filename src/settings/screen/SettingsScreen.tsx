import { useNav } from "../../nav/NavProvider";
import { viewAttrs } from "../../nav/attrs";
import { TabRow } from "../../nav/TabRow";
import { openTab } from "../../nav/tabs";
import { orderedSettingsCards } from "../registry";
import { SETTINGS_STRINGS, SETTINGS_TABS } from "./strings";
import "./settings.css";

/**
 * The Settings screen (host window only; it has no "Send to screen"): the registered cards of the
 * open tab (US-063), in registry order, in a scrollable two-column grid. Each card renders its own panel.
 */
export function SettingsScreen() {
  const nav = useNav();
  const tab = (openTab(SETTINGS_TABS, nav.current) ?? SETTINGS_TABS[0]).id;
  return (
    <section className="settings" {...viewAttrs(nav.current)}>
      <div className="settings__tabs">
        <TabRow label={SETTINGS_STRINGS.tabs} tabs={SETTINGS_TABS} selected={tab} onSelect={nav.selectTab} />
      </div>
      {orderedSettingsCards(tab).map(({ id, component: Card }) => (
        <div key={id} className="settings__slot" data-settings-card={id}>
          <Card />
        </div>
      ))}
    </section>
  );
}

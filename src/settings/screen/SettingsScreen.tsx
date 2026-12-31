import { useState } from "react";
import { useNav } from "../../nav/NavProvider";
import { viewAttrs } from "../../nav/attrs";
import { orderedSettingsCards } from "../registry";
import { SETTINGS_STRINGS, SETTINGS_TABS, type SettingsTab } from "./strings";
import "./settings.css";

/**
 * The Settings screen (host window only; it has no "Send to screen"): the registered cards of the
 * open tab (US-063), in registry order, in a scrollable two-column grid. Each card renders its own panel.
 */
export function SettingsScreen() {
  const { current } = useNav();
  const [tab, setTab] = useState<SettingsTab>(SETTINGS_TABS[0].id);
  return (
    <section className="settings" {...viewAttrs(current)}>
      <div className="settings__tabs" role="tablist" aria-label={SETTINGS_STRINGS.tabs}>
        {SETTINGS_TABS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" className="settings__tab" aria-selected={id === tab} data-settings-tab={id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {orderedSettingsCards(tab).map(({ id, component: Card }) => (
        <div key={id} className="settings__slot" data-settings-card={id}>
          <Card />
        </div>
      ))}
    </section>
  );
}

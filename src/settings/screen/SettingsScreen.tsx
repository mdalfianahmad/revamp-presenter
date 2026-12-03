import { useNav } from "../../nav/NavProvider";
import { viewAttrs } from "../../nav/attrs";
import { orderedSettingsCards } from "../registry";
import "./settings.css";

/**
 * The Settings screen: the registered cards, in order, in a scrollable two-column grid.
 * Settings exists only in the host window; it has no "Send to screen" (US-040-AC6).
 */
export function SettingsScreen() {
  const nav = useNav();
  return (
    <section className="settings" {...viewAttrs(nav.current)}>
      {orderedSettingsCards().map(({ id, component: Card }) => (
        <div key={id} className="settings__slot" data-settings-card={id}>
          <Card />
        </div>
      ))}
    </section>
  );
}

import { useNav } from "../../nav/NavProvider";
import { viewAttrs } from "../../nav/attrs";
import { orderedSettingsCards } from "../registry";
import "./settings.css";

/**
 * The Settings screen (host window only; it has no "Send to screen"): every registered card,
 * in registry order, in a scrollable two-column grid. Each card renders its own panel.
 */
export function SettingsScreen() {
  const { current } = useNav();
  return (
    <section className="settings" {...viewAttrs(current)}>
      {orderedSettingsCards().map(({ id, component: Card }) => (
        <div key={id} className="settings__slot" data-settings-card={id}>
          <Card />
        </div>
      ))}
    </section>
  );
}

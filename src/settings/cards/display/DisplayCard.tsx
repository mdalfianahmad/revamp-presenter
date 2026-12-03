/**
 * Settings card "Display" (US-040): Present to, the big-window option, the idle screen and the
 * default page text size. Each control saves its own config key; none of it is ever sent to the
 * audience, and the card has no "Send to screen" (US-040-AC6).
 */
import { useHostBridge } from "../../../app/shell/bridge-context";
import { useConfigState, useConfigStore } from "../../../config/react";
import { isMenu, type IdleScreen, type MenuNode } from "../../../config/schema";
import { TARGET_AUTO } from "../../../displays/limits";
import { monitorIds } from "../../../displays/monitors";
import { useMonitors } from "../../../displays/useMonitors";
import { EditableField } from "../resources/EditableField";
import "./display.css";
import { DISPLAY_CARD_STRINGS as S } from "./strings";
import { parseTextSize } from "./validate";

/** The programme menus under Home, in tree order, with the labels the Home screen shows. */
function programmes(root: MenuNode): { id: IdleScreen; label: string }[] {
  const out: { id: IdleScreen; label: string }[] = [];
  for (const node of root.children) {
    if (isMenu(node) && node.programme) out.push({ id: node.programme, label: node.label });
  }
  return out;
}

export function DisplayCard() {
  const bridge = useHostBridge();
  const store = useConfigStore();
  const { config, readOnly } = useConfigState();
  const found = useMonitors(bridge);

  const monitors = found?.monitors ?? [];
  const ids = monitorIds(monitors);
  const target = config.display.target;
  const connected = target === TARGET_AUTO || ids.includes(target);
  const idle: { value: IdleScreen; label: string }[] = [
    { value: "none", label: S.idleNone },
    ...programmes(config.resources).map((p) => ({ value: p.id, label: p.label })),
  ];

  return (
    <div className="card display-card" data-card="display">
      <h2>{S.title}</h2>
      <label className="display-card__label">
        {S.presentTo}
        <select
          className="field-input"
          data-field="present-to"
          value={target}
          disabled={readOnly}
          onChange={(e) => {
            const next = e.target.value;
            void store.update((c) => {
              c.display.target = next;
            });
          }}
        >
          <option value={TARGET_AUTO}>{S.auto}</option>
          {monitors.map((m, i) => (
            <option key={ids[i]} value={ids[i]}>
              {`${ids[i]} ${m.width}${S.sizeTimes}${m.height}`}
            </option>
          ))}
          {!connected && <option value={target}>{`${target} (${S.notConnected})`}</option>}
        </select>
      </label>
      <label className="display-card__check">
        <input
          type="checkbox"
          data-field="fallback"
          checked={config.display.fallbackWindow}
          disabled={readOnly}
          onChange={(e) => {
            const next = e.target.checked;
            void store.update((c) => {
              c.display.fallbackWindow = next;
            });
          }}
        />
        {S.fallback}
      </label>
      <label className="display-card__label">
        {S.idleScreen}
        <select
          className="field-input"
          data-field="idle-screen"
          value={config.idle.screen}
          disabled={readOnly}
          onChange={(e) => {
            const next = e.target.value as IdleScreen;
            void store.update((c) => {
              c.idle.screen = next;
            });
          }}
        >
          {idle.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="display-card__label">
        {S.textSize}
        <EditableField
          field="text-size"
          name={S.textSize}
          value={String(config.text.defaultZoom)}
          readOnly={readOnly}
          validate={(draft) => (parseTextSize(draft) === null ? S.textSizeInvalid : null)}
          onCommit={(draft) => {
            const n = parseTextSize(draft);
            if (n === null) return;
            void store.update((c) => {
              c.text.defaultZoom = n;
            });
          }}
        />
      </label>
    </div>
  );
}

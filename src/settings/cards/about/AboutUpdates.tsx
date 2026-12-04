import { useConfigState, useConfigStore } from "../../../config/react";
import { useUpdates } from "../../../updates/react";
import { UPDATE_STRINGS as S } from "../../../updates/strings";

/**
 * Session 9 rows of the About card (UI-D10): the running version (US-045-AC8), "Check for
 * updates" with its outcome (US-045-AC7) and the "check when the app opens" setting.
 */
export function AboutUpdates() {
  const { store, state } = useUpdates();
  const { config, readOnly } = useConfigState();
  const config$ = useConfigStore();
  const report = state.report;
  const result = state.checking ? S.checking : report === null ? null : report.kind === "latest" ? S.latest : report.kind === "available" ? S.available(report.version) : report.message;
  return (
    <div className="about-updates" data-about-updates>
      {state.running && <p data-app-version>{S.version(state.running)}</p>}
      <div className="about-updates__row">
        <button type="button" className="button" disabled={state.checking} onClick={() => void store.checkNow()}>
          {S.checkNow}
        </button>
        {result && (
          <span role="status" data-update-result>
            {result}
          </span>
        )}
      </div>
      <label className="about-updates__row">
        <input
          type="checkbox"
          data-field="updates-check-on-start"
          checked={config.updates.checkOnStart}
          disabled={readOnly}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            config$.update((draft) => {
              draft.updates.checkOnStart = on;
            });
          }}
        />
        {S.checkOnStart}
      </label>
    </div>
  );
}

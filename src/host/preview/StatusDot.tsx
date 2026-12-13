/**
 * Live status in the top bar (US-032-AC1): "Display ready", "Live", "Audience: black" or
 * "No display", in text, with a dot that is red only while live and not black.
 */
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import "./preview.css";

const S = PRESENTING_STRINGS.status;

export function StatusDot() {
  const { state, screenAvailable, tabletsOnly } = usePresenting();
  const text = !screenAvailable ? (tabletsOnly ? S.tabletsOnly : S.none) : state.audience === "live" ? S.live : state.audience === "black" ? S.black : S.ready;
  const red = state.audience === "live";
  return (
    <div className="status">
      <div className="status__line">
        <span className={`status__dot${red ? " status__dot--red" : ""}`} data-status-dot={state.audience} aria-hidden="true" />
        <span data-status role="status">
          {text}
        </span>
      </div>
      <div className="status__caption">{PRESENTING_STRINGS.previewLabel}</div>
    </div>
  );
}

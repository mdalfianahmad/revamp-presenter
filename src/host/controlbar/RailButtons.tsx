/**
 * The rail's Present/Stop and Black buttons (US-031-AC3, AC4, AC5), mounted in the shell's
 * `railPresent` and `railBlack` slots. They keep the rail's look and `data-rail` ids.
 */
import { Icon } from "../../app/shell/icons";
import { NAV_STRINGS } from "../../nav/strings";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import { BlackButton } from "./BlackButton";
import "./controlbar.css";

/** Reads "Stop" and stops while live or black; reads "Present" and sends the current view while idle. */
export function RailPresent() {
  const p = usePresenting();
  const presenting = p.state.audience !== "idle";
  return (
    <button
      type="button"
      className={`rail__button${presenting ? " rail__button--live" : ""}`}
      data-rail="present"
      disabled={!presenting && !p.canSend}
      onClick={presenting ? p.stop : p.pressSend}
    >
      <Icon name="present" />
      {presenting ? PRESENTING_STRINGS.stop : NAV_STRINGS.rail.present}
    </button>
  );
}

/** The same Black control as the bar's (one component), with the rail's look. */
export function RailBlack() {
  return (
    <BlackButton className="rail__button rail__button--black" railId="black">
      <Icon name="black" />
    </BlackButton>
  );
}

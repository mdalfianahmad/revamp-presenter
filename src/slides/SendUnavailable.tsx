/**
 * "Send to screen" shown disabled, for a content view in a failure state (US-018-AC4, and the
 * page failures of US-015). It registers nothing, so the rail Present button is disabled too.
 */
import { PRESENTING_STRINGS } from "../presenting/strings";

export function SendUnavailable() {
  return (
    <div className="send-to-screen" data-send-to-screen>
      <button type="button" className="send-to-screen__button" disabled>
        {PRESENTING_STRINGS.send}
      </button>
    </div>
  );
}

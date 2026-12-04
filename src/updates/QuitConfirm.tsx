import { useEffect, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { QUIT_STRINGS as S } from "./strings";

/**
 * US-047-AC2: the native side keeps the host window open when it is closed while the audience is
 * live or black, and asks here. Quit closes the app (the audience window with it); Cancel closes
 * this question and changes nothing else.
 */
export function QuitConfirm() {
  const bridge = useHostBridge();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    let off: (() => void) | undefined;
    let live = true;
    void bridge.onQuitRequested(() => setAsking(true)).then((u) => {
      if (live) off = u;
      else u();
    });
    return () => {
      live = false;
      off?.();
    };
  }, [bridge]);
  if (!asking) return null;
  return (
    <div className="quit-confirm" data-quit-confirm>
      <div role="alertdialog" aria-modal="true" aria-label={S.question} className="quit-confirm__box">
        <p>{S.question}</p>
        <div className="quit-confirm__buttons">
          <button type="button" className="button" onClick={() => void bridge.appQuit()}>
            {S.quit}
          </button>
          <button type="button" className="button" autoFocus onClick={() => setAsking(false)}>
            {S.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

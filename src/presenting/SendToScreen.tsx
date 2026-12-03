/**
 * "Send to screen" (UI-D2): every content view renders this once. Pressing it sends a snapshot
 * of what the view shows (`content()` is read at that moment). While mounted it is also what
 * the rail Present button presses (US-031-AC4). A failure shows its message under the button.
 */
import { useEffect, useRef, useState } from "react";
import { usePresenting } from "./PresentingProvider";
import { PRESENTING_STRINGS } from "./strings";
import type { LiveContent } from "./types";
import "./presenting.css";

export interface SendToScreenProps {
  /** The content as the view shows it now. Called on press; the result is copied. */
  content: () => LiveContent;
}

export function SendToScreen({ content }: SendToScreenProps) {
  const presenting = usePresenting();
  const [error, setError] = useState<string | null>(null);
  const press = useRef<() => void>(() => undefined);
  const { send, registerSend } = presenting;
  useEffect(() => {
    press.current = () => setError(send(content()));
  });
  useEffect(() => registerSend(() => press.current()), [registerSend]);
  return (
    <div className="send-to-screen" data-send-to-screen>
      <button type="button" className="send-to-screen__button" onClick={() => press.current()}>
        {PRESENTING_STRINGS.send}
      </button>
      {error && (
        <p role="alert" className="send-to-screen__error">
          {error}
        </p>
      )}
    </div>
  );
}

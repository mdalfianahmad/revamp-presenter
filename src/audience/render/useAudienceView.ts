/**
 * The audience page's view of presenting state: listens first, then asks once for the current
 * state (US-001-AC4), so a page created or reloaded while live shows the live content without
 * the host pressing Send again. Read-only: it only uses `requestPresenting` and `onPresenting`.
 */
import { useEffect, useState } from "react";
import type { AudienceBridge } from "../../platform/bridge";

export function useAudienceView(bridge: AudienceBridge): unknown {
  const [view, setView] = useState<unknown>(null);
  useEffect(() => {
    let active = true;
    let pushed = false;
    let stop: (() => void) | undefined;
    bridge
      .onPresenting((next) => {
        pushed = true;
        if (active) setView(next);
      })
      .then((unsubscribe) => {
        if (active) stop = unsubscribe;
        else unsubscribe();
      });
    bridge.requestPresenting().then((current) => {
      // A state pushed while the request was in flight is newer than the answer.
      if (active && !pushed) setView(current);
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [bridge]);
  return view;
}

/** The audience window's size in CSS pixels, following resizes. */
export function useViewportSize(): { width: number; height: number } {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

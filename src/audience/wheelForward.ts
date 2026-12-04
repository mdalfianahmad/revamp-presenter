/**
 * Session 16 (PRD US-001-AC3, its one exception, approved by Alfian on 4 December 2026): a mouse
 * or trackpad wheel over the audience window while text is live (or black) is passed to the host
 * as a wheel intent. The audience page changes nothing itself and passes on no other input; the
 * host's presenting reducer decides, by the same rules as the wheel over its preview.
 */
import { useEffect, useRef } from "react";
import type { AudienceBridge } from "../platform/bridge";
import { audienceForwardsWheel } from "../presenting/wheel";

export function useWheelForward(bridge: AudienceBridge, view: unknown): void {
  const latest = useRef(view);
  useEffect(() => {
    latest.current = view;
  });
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!audienceForwardsWheel(latest.current) || !Number.isFinite(e.deltaY) || e.deltaY === 0) return;
      bridge.sendWheel({ deltaY: e.deltaY, deltaMode: e.deltaMode }).catch(() => undefined);
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, [bridge]);
}

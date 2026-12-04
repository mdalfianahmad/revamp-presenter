/**
 * Audience window entry (audience.html). Renders only the state it is given; it has no
 * control and no path to change presenting state (US-001-AC2, US-001-AC3).
 *
 * Session 3: mounts the renderer and requests the current state on load (US-001-AC4),
 * through the read-only `AudienceBridge`.
 *
 * Session 16: a wheel over live text is passed to the host as an intent (`wheelForward.ts`);
 * the page itself still changes nothing (US-001-AC3, its exception).
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { AudienceBridge } from "../platform/bridge";
import { getAudienceBridge } from "../platform";
import { AudienceRenderer } from "./render/AudienceRenderer";
import { useAudienceView, useViewportSize } from "./render/useAudienceView";
import { useWheelForward } from "./wheelForward";
import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/audience.css";

export interface AudienceAppProps {
  /** Read-only bridge. The audience page never receives the host bridge. */
  bridge: AudienceBridge;
}

export function AudienceApp({ bridge }: AudienceAppProps) {
  const view = useAudienceView(bridge);
  // Session 16: the one input passed on to the host (US-001-AC3, its exception).
  useWheelForward(bridge, view);
  const { width, height } = useViewportSize();
  return (
    <div className="audience-root" data-audience-root>
      <AudienceRenderer view={view as Parameters<typeof AudienceRenderer>[0]["view"]} width={width} height={height} />
    </div>
  );
}

const el = document.getElementById("root");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <AudienceApp bridge={getAudienceBridge()} />
    </StrictMode>,
  );
}

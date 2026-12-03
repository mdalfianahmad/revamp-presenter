/**
 * Audience window entry (audience.html). Renders only the state it is given; it has no
 * control and no path to change presenting state (US-001-AC2, US-001-AC3).
 *
 * Minimal shell: shows the idle screen. Session 3 mounts the renderer here and requests
 * state on load, through the read-only `AudienceBridge`.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { AudienceBridge } from "../platform/bridge";
import { getAudienceBridge } from "../platform";
import revampLogo from "../../assets/logos/revamp.png";
import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/audience.css";

/** Default idle screen (config `idle.screen` default `revamp`, PRD Shared contracts). */
const IDLE_SCREEN = { logo: revampLogo, alt: "Revamp", caption: "REVAMP.SG" } as const;

export interface AudienceAppProps {
  /** Read-only bridge. The audience page never receives the host bridge. */
  bridge: AudienceBridge;
}

export function AudienceApp(_props: AudienceAppProps) {
  return (
    <div className="audience-root" data-audience-root>
      <div className="audience-idle" data-audience-screen="idle">
        <img src={IDLE_SCREEN.logo} alt={IDLE_SCREEN.alt} draggable={false} />
        <div className="audience-idle-caption">{IDLE_SCREEN.caption}</div>
      </div>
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

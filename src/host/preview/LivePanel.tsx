/**
 * The live preview panel (session 14, Alfian's request of 4 December 2026: "let's try giving live
 * preview a larger panel"). While the audience is live or black (exactly when the control bar
 * shows) and the presenter has not collapsed it, the audience preview and the live status sit in
 * a panel docked on the right of the content area. Sizes step with the window width
 * (`presenting/limits.ts`); labels are in `presenting/strings.ts`. Collapsing is host UI state
 * only (`panel-state.ts`). The toggle is an ordinary button: the presenting key router still
 * gets the arrow keys first (US-030).
 */
import { livePanelPreviewSize, livePanelWidth } from "../../presenting/limits";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import { setLivePanelCollapsed, useLivePanelCollapsed } from "./panel-state";
import { Preview } from "./Preview";
import { StatusDot } from "./StatusDot";
import { useWindowWidth } from "./useWindowWidth";
import "./preview.css";

const S = PRESENTING_STRINGS.panel;

/** Live (or black) per the control bar's condition, and whether the panel is showing. */
export function useLivePanelShown(): { live: boolean; shown: boolean } {
  const { state } = usePresenting();
  const collapsed = useLivePanelCollapsed();
  const live = state.audience !== "idle" && state.live !== null;
  return { live, shown: live && !collapsed };
}

export function LivePanelToggle() {
  const collapsed = useLivePanelCollapsed();
  return (
    <button
      type="button"
      className="live-panel__toggle"
      data-live-panel-toggle
      aria-expanded={!collapsed}
      onClick={() => setLivePanelCollapsed(!collapsed)}
    >
      {collapsed ? S.expand : S.collapse}
    </button>
  );
}

export function LivePanel() {
  const { shown } = useLivePanelShown();
  const windowWidth = useWindowWidth();
  if (!shown) return null;
  const size = livePanelPreviewSize(windowWidth);
  return (
    <aside className="live-panel" data-live-panel aria-label={S.label} style={{ width: `${livePanelWidth(size.width)}px` }}>
      <div className="live-panel__head">
        <StatusDot />
        <LivePanelToggle />
      </div>
      <Preview size={size} />
    </aside>
  );
}

/** The top bar's status slot: the status, unless the live panel carries it. */
export function TopBarStatus() {
  const { shown } = useLivePanelShown();
  return shown ? null : <StatusDot />;
}

/** The top bar's preview slot: the small preview unless the live panel shows it, plus "Show preview" while collapsed. */
export function TopBarPreview() {
  const { live, shown } = useLivePanelShown();
  if (shown) return null;
  return (
    <>
      <Preview />
      {live && <LivePanelToggle />}
    </>
  );
}

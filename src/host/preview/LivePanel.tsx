/**
 * The live preview panel (session 14, Alfian's request of 4 December 2026: "let's try giving live
 * preview a larger panel"). While the audience is live or black (exactly when the control bar
 * shows) and the presenter has not collapsed it, the audience preview and the live status sit in
 * a panel docked on the right of the content area. Sizes step with the window width
 * (`presenting/limits.ts`); labels are in `presenting/strings.ts`. Collapsing is host UI state
 * only (`panel-state.ts`). The toggle is an ordinary button: the presenting key router still
 * gets the arrow keys first (US-030).
 *
 * Session 34 (Alfian's request of 25 December 2026): after Send the live preview takes the large
 * area and the private view the side panel; opening another view, or the swap button, changes them
 * back (US-032-AC5 to AC7). Neither pane is ever unmounted by a swap: the outlet's CSS places them
 * (`shell.css`), so a long PDF is not drawn again.
 */
import { useLayoutEffect, useRef } from "react";
import { useNav } from "../../nav/NavProvider";
import { fitPreview, livePanelPreviewSize, livePanelWidth, PREVIEW_BORDER_PX } from "../../presenting/limits";
import { liveHint, livePosition } from "../../presenting/position";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import { fillMessage } from "../../slides/strings";
import { setLivePanelCollapsed, setMainPane, useLivePanelCollapsed, useMainPane } from "./panel-state";
import { Preview } from "./Preview";
import { StatusDot } from "./StatusDot";
import { useElementSize } from "./useElementSize";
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

/**
 * Session 23 (Alfian's request of 10 December 2026): under the preview, the live slide or page
 * counter, and a hint naming the keys or the wheel that drive the live content.
 */
function LiveFooter() {
  const { state } = usePresenting();
  const at = livePosition(state.live);
  const hint = liveHint(state);
  if (!at && !hint) return null;
  return (
    <div className="live-panel__foot">
      {at && (
        <span className="live-panel__counter" data-live-position aria-label={fillMessage(S.counterLabel[at.unit], { n: at.n, total: at.total })}>
          {fillMessage(S.counter, { n: at.n, total: at.total })}
        </span>
      )}
      {hint && (
        <span className="live-panel__hint" data-live-hint>
          {hint}
        </span>
      )}
    </div>
  );
}

/** The side panel's width, whichever pane is in it. */
export function useSidePaneWidth(): number {
  return livePanelWidth(livePanelPreviewSize(useWindowWidth()).width);
}

/** Session 34: swap the large area and the side panel by hand (US-032-AC7). */
function SwapToggle() {
  const main = useMainPane();
  return (
    <button type="button" className="live-panel__toggle" data-live-swap onClick={() => setMainPane(main === "live" ? "browse" : "live")}>
      {main === "live" ? S.browseLarge : S.liveLarge}
    </button>
  );
}

/** Which pane is large follows Send, navigation and Stop (US-032-AC5, AC6). */
function useMainPaneRules(live: boolean) {
  const { sends, canSend } = usePresenting();
  const { current } = useNav();
  const seen = useRef({ sends, current });
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { sends, current };
    if (!live || before.current !== current) setMainPane("browse");
    // Only a view that offers Send: the QR code sent from Settings leaves Settings large.
    else if (before.sends !== sends && canSend) setMainPane("live");
  }, [live, sends, canSend, current]);
  useLayoutEffect(() => () => setMainPane("browse"), []);
}

/** The preview at the side panel's size, or as large as the large area allows. */
function PanelPreview({ large }: { large: boolean }) {
  const space = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(space);
  const side = livePanelPreviewSize(useWindowWidth());
  const border = 2 * PREVIEW_BORDER_PX;
  return (
    <div className="live-panel__space" ref={space}>
      <Preview size={large ? fitPreview(width - border, height - border) : side} />
    </div>
  );
}

export function LivePanel() {
  const { live, shown } = useLivePanelShown();
  const large = useMainPane() === "live";
  const sideWidth = useSidePaneWidth();
  useMainPaneRules(live);
  if (!shown) return null;
  return (
    <aside className={`live-panel${large ? " live-panel--large" : ""}`} data-live-panel aria-label={S.label} style={large ? undefined : { width: `${sideWidth}px` }}>
      <div className="live-panel__head">
        <StatusDot />
        <div className="live-panel__buttons">
          <SwapToggle />
          <LivePanelToggle />
        </div>
      </div>
      <PanelPreview large={large} />
      <LiveFooter />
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

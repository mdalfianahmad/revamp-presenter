/**
 * The audience preview (US-032-AC2..AC4): the audience renderer drawing the host's presenting
 * state at the reference 16:9 size, scaled down. It is rendered from state, never captured from
 * the audience window. It also measures live text for scroll steps.
 *
 * Session 14 (Alfian's request of 4 December 2026): while live or black the preview moves into
 * its own panel docked right of the content area (LivePanel.tsx), at the size the panel gives
 * it; collapsed, or while idle, the design's small preview stays in the top bar. There is one
 * preview at a time and one renderer.
 *
 * Session 16 (Alfian's request of 4 December 2026): the mouse wheel or trackpad over the preview
 * scrolls live text, through the presenting reducer like the keys (`presenting/wheel.ts`). The
 * listener is not passive, so a used wheel event does not also scroll the panel.
 */
import { useEffect, useRef } from "react";
import { AudienceRenderer, TextContent, measureText } from "../../audience/render/AudienceRenderer";
import { AUDIENCE_REFERENCE, PREVIEW_SIZE } from "../../presenting/limits";
import { setTextMeasure } from "../../presenting/metrics";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import "./preview.css";

export function Preview({ size = PREVIEW_SIZE }: { size?: { width: number; height: number } }) {
  const { view, wheel, wheelBusy } = usePresenting();
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => setTextMeasure(() => measureText(box.current)), []);
  const latestWheel = useRef(wheel);
  useEffect(() => {
    latestWheel.current = wheel;
  });
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (latestWheel.current(e)) e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const scale = size.width / AUDIENCE_REFERENCE.width;
  return (
    <div
      ref={frame}
      className="preview"
      data-preview
      data-wheel-busy={wheelBusy}
      role="img"
      aria-label={PRESENTING_STRINGS.previewLabel}
      style={{ width: `${size.width}px`, height: `${size.height}px` }}
    >
      <div
        ref={box}
        className="preview__stage"
        aria-hidden="true"
        style={{ width: `${AUDIENCE_REFERENCE.width}px`, height: `${AUDIENCE_REFERENCE.height}px`, transform: `scale(${scale})` }}
      >
        <AudienceRenderer view={view} width={AUDIENCE_REFERENCE.width} height={AUDIENCE_REFERENCE.height} />
        {/* While black the room sees nothing, but live text still scrolls (US-030-AC7, wheel): lay it
            out hidden, exactly as the audience would, so the scroll steps can be measured. */}
        {view.audience === "black" && view.live?.kind === "text" && (
          <div className="audience-screen preview__measure" aria-hidden="true" style={{ width: `${AUDIENCE_REFERENCE.width}px`, height: `${AUDIENCE_REFERENCE.height}px` }}>
            <TextContent payload={view.live.payload} width={AUDIENCE_REFERENCE.width} height={AUDIENCE_REFERENCE.height} />
          </div>
        )}
      </div>
    </div>
  );
}


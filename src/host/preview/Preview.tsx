/**
 * The audience preview in the top bar (US-032-AC2..AC4): the audience renderer drawing the
 * host's presenting state at the reference 16:9 size, scaled down. It is rendered from state,
 * never captured from the audience window. It also measures live text for scroll steps.
 *
 * While live or black (whenever the control bar shows) it is larger (session 13, Alfian's
 * request of 4 December 2026): anchored in the top bar's preview slot, it reaches up into the
 * room the control bar keeps free at its right end. Sizes come from `presenting/limits.ts`.
 */
import { useEffect, useRef } from "react";
import { AudienceRenderer, measureText } from "../../audience/render/AudienceRenderer";
import { AUDIENCE_REFERENCE, LIVE_PREVIEW_INSET_PX, LIVE_PREVIEW_SIZE, PREVIEW_BORDER_PX, PREVIEW_SIZE } from "../../presenting/limits";
import { setTextMeasure } from "../../presenting/metrics";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import "./preview.css";

export function Preview() {
  const { view, state } = usePresenting();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setTextMeasure(() => measureText(box.current)), []);
  // The same condition as the control bar (src/host/controlbar/ControlBar.tsx).
  const large = state.audience !== "idle" && state.live !== null;
  const size = large ? LIVE_PREVIEW_SIZE : PREVIEW_SIZE;
  const scale = size.width / AUDIENCE_REFERENCE.width;
  return (
    <div className="preview-anchor" style={large ? { width: `${size.width + 2 * PREVIEW_BORDER_PX}px` } : undefined}>
      <div
        className={large ? "preview preview--live" : "preview"}
        data-preview
        role="img"
        aria-label={PRESENTING_STRINGS.previewLabel}
        style={{ width: `${size.width}px`, height: `${size.height}px`, ...(large ? { bottom: `${LIVE_PREVIEW_INSET_PX}px` } : {}) }}
      >
        <div
          ref={box}
          className="preview__stage"
          aria-hidden="true"
          style={{ width: `${AUDIENCE_REFERENCE.width}px`, height: `${AUDIENCE_REFERENCE.height}px`, transform: `scale(${scale})` }}
        >
          <AudienceRenderer view={view} width={AUDIENCE_REFERENCE.width} height={AUDIENCE_REFERENCE.height} />
        </div>
      </div>
    </div>
  );
}

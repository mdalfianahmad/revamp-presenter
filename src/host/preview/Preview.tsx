/**
 * The audience preview in the top bar (US-032-AC2..AC4): the audience renderer drawing the
 * host's presenting state at the reference 16:9 size, scaled down. It is rendered from state,
 * never captured from the audience window. It also measures live text for scroll steps.
 */
import { useEffect, useRef } from "react";
import { AudienceRenderer } from "../../audience/render/AudienceRenderer";
import { AUDIENCE_REFERENCE, PREVIEW_SIZE } from "../../presenting/limits";
import { setTextMeasure } from "../../presenting/metrics";
import { usePresenting } from "../../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../../presenting/strings";
import "./preview.css";

export function Preview() {
  const { view } = usePresenting();
  const box = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      setTextMeasure(() => {
        const scroller = box.current?.querySelector<HTMLElement>("[data-audience-text-scroller]");
        const column = scroller?.querySelector<HTMLElement>("[data-audience-text-column]");
        if (!scroller || !column) return null;
        return { viewport: scroller.clientHeight, content: column.offsetHeight };
      }),
    [],
  );
  const scale = PREVIEW_SIZE.width / AUDIENCE_REFERENCE.width;
  return (
    <div
      className="preview"
      data-preview
      role="img"
      aria-label={PRESENTING_STRINGS.previewLabel}
      style={{ width: `${PREVIEW_SIZE.width}px`, height: `${PREVIEW_SIZE.height}px` }}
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
  );
}

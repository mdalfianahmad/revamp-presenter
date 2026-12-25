/**
 * The one slide viewer (SESSIONS.md): web slides (US-012) and PDF pages (US-017) both use it.
 * One slide at a time on a stage, a counter "n / total", previous and next (no wrap), and a
 * thumbnail strip whose thumbnails are drawn only once they scroll into view (US-012-AC6,
 * US-017-AC4). Left and Right reach it through the key router, so they move the host's slide
 * only when nothing is live or the presenting keyboard is off (US-012-AC3).
 *
 * Session 34 (US-032-AC8): while the view is in the side panel (the live preview is large) the
 * strip becomes a scrollable grid of numbered thumbnails in place of the stage.
 *
 * What a slide looks like is the caller's: `renderSlide` for the stage, `renderThumb` for a
 * thumbnail. "Send to screen" sends `sendContent(index)` for the slide shown (US-012-AC4,
 * US-017-AC3); without it the button is shown disabled (US-018-AC4).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMainPane } from "../host/preview/panel-state";
import { SendToScreen } from "../presenting/SendToScreen";
import { useHostKeys } from "../presenting/keys";
import type { LiveContent } from "../presenting/types";
import { SendUnavailable } from "./SendUnavailable";
import { currentSection, type SlideSection } from "./sections";
import { fillMessage, SLIDE_STRINGS as S } from "./strings";
import "./slides.css";

export interface SlideViewerProps {
  count: number;
  /** The stage content for slide `index` (0-based). */
  renderSlide(index: number): ReactNode;
  /** A thumbnail's content; called only once that thumbnail has been in view. */
  renderThumb(index: number): ReactNode;
  /** What "Send to screen" sends for slide `index`; null shows the button disabled. */
  sendContent: ((index: number) => LiveContent) | null;
  /** Stage background: the page surface, or black for letterboxed PDF pages. */
  stage?: "surface" | "black";
  /** Called whenever the shown slide changes. */
  onIndexChange?(index: number): void;
  /** Session 17: the slide shown first (0-based; default 0), e.g. a qasidah's first page. */
  initialIndex?: number;
  /** Session 24: the page's sections in slide order; a button each, above the stage. */
  sections?: readonly SlideSection[];
}

/** A thumbnail's content, drawn once the thumbnail has scrolled into the strip's view. */
function LazyThumb({ index, strip, render }: { index: number; strip: React.RefObject<HTMLDivElement | null>; render: (i: number) => ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Without IntersectionObserver every thumbnail is drawn at once.
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { root: strip.current, rootMargin: "120px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [seen, strip]);
  return (
    <span ref={ref} className="slide-thumb__content" data-thumb-loaded={seen ? "true" : "false"}>
      {seen ? render(index) : <span className="slide-thumb__n">{index + 1}</span>}
    </span>
  );
}

export function SlideViewer({ count, renderSlide, renderThumb, sendContent, stage = "surface", onIndexChange, initialIndex = 0, sections = [] }: SlideViewerProps) {
  const [index, setIndex] = useState(() => Math.min(Math.max(0, count - 1), Math.max(0, initialIndex)));
  const strip = useRef<HTMLDivElement>(null);
  const small = useMainPane() === "live";
  const last = Math.max(0, count - 1);
  const go = (next: number) => {
    const clamped = Math.min(last, Math.max(0, next));
    if (clamped !== index) setIndex(clamped);
  };
  useEffect(() => {
    onIndexChange?.(index);
  }, [index, onIndexChange]);
  // Keep the current thumbnail in view of the strip.
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>(`[data-thumb-index="${index}"]`);
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [index, small]);
  useHostKeys((e) => {
    if (e.key === "ArrowRight") {
      go(index + 1);
      return true;
    }
    if (e.key === "ArrowLeft") {
      go(index - 1);
      return true;
    }
    return false;
  });

  const inSection = currentSection(sections, index);

  return (
    <div className={`slide-viewer${small ? " slide-viewer--small" : ""}`} data-slide-viewer>
      {sections.length > 0 && count > 0 && (
        <div className="slide-viewer__sections" role="group" aria-label={S.sections} data-slide-sections>
          {sections.map((section, i) => (
            <button
              key={section.index}
              type="button"
              className="slide-section"
              aria-current={i === inSection ? "true" : undefined}
              data-slide-section
              onClick={() => go(section.index)}
            >
              {section.label}
            </button>
          ))}
        </div>
      )}
      <div className={`slide-viewer__stage slide-viewer__stage--${stage}`} data-slide-stage data-stage={stage} data-slide-index={index}>
        {count > 0 ? renderSlide(index) : null}
      </div>
      <div className="slide-viewer__controls">
        <button type="button" className="slide-viewer__step" aria-label={S.previous} disabled={index === 0} onClick={() => go(index - 1)}>
          ←
        </button>
        <span className="slide-viewer__counter" data-slide-counter>
          {fillMessage(S.counter, { n: count > 0 ? index + 1 : 0, total: count })}
        </span>
        <button type="button" className="slide-viewer__step" aria-label={S.next} disabled={index >= last} onClick={() => go(index + 1)}>
          →
        </button>
        <span className="slide-viewer__hint">{S.hint}</span>
        <div className="slide-viewer__send">{sendContent ? <SendToScreen content={() => sendContent(index)} /> : <SendUnavailable />}</div>
      </div>
      <div className="slide-viewer__strip" ref={strip} role="group" aria-label={S.strip} data-thumb-strip>
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            type="button"
            className="slide-thumb"
            aria-label={fillMessage(S.thumb, { n: i + 1 })}
            aria-current={i === index ? "true" : undefined}
            data-thumb
            data-thumb-index={i}
            onClick={() => go(i)}
          >
            <LazyThumb index={i} strip={strip} render={renderThumb} />
            {small && (
              <span className="slide-thumb__number" data-thumb-number aria-hidden="true">
                {i + 1}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

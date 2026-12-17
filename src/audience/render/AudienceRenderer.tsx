/**
 * Draws one audience view: idle, black, or the live content. A pure function of the view and
 * the surface size; the audience page and the host preview both use it, so the preview shows
 * exactly what the room sees (US-032-AC4). It never reads host state or config.
 *
 * - slides, pdf, image: one image centred on black, as large as fits, aspect ratio kept.
 *   Slides draw the payload's `sources` entry when there is one (session 11: the host's cached
 *   copy, sent as a data URL), else the image's own address. A slide image that cannot be shown
 *   gives the slide placeholder (the SLIDE-IMG sentence, as the host's slide view shows) instead of a
 *   broken image. Nothing is fetched or looked up here: only the given state is drawn.
 * - text: the content in a centred column; base size = height / 45 x zoom. Its blocks are centred
 *   by the shared page-text class, as the host text view's (session 16).
 * - quran: the current page of the verses, paginated at this size (`src/quran/QuranPage.tsx`).
 * - idle: by `idleScreen`: `none` is black, otherwise the logo on a cream plate.
 */
import { seedConfig } from "../../config/seed";
import { LOGO_BLEND_CLASS, PROGRAMME_LOGOS } from "../../nav/logos";
import { AUDIENCE_TEXT_COLUMN_SHARE, AUDIENCE_TEXT_DIVISOR } from "../../presenting/limits";
import type { IdleScreen } from "../../config/schema";
import type { AudienceView, LiveContent, SlidesPayload, TextPayload } from "../../presenting/types";
import { parseAudienceView } from "../../presenting/validate";
import { SafeHtml } from "./SafeHtml";
import { userMessage } from "../../log/errors";
import { fillMessage } from "../../slides/strings";
import { useEffect, useState } from "react";
import type { Timers } from "../../platform/remote";
import { QuranPage } from "../../quran/QuranPage";
import { PAGE_TEXT_CLASS } from "../../text/page-text";
import "./render.css";

/** Idle screen when no state has been published yet: the config default. */
const DEFAULT_IDLE = seedConfig().idle.screen;

export interface AudienceRendererProps {
  view: AudienceView | null;
  /**
   * The check applied to `view` before it is drawn. The audience window and the host preview use
   * the default, `parseAudienceView`. The tablet page (session 27) passes its own, which accepts
   * `/asset/` image paths in place of data URLs (`src/remote/view.ts`).
   */
  parse?: (view: unknown, fallbackIdle: IdleScreen) => AudienceView | null;
  /** Size of the surface in CSS pixels (the audience window, or the preview's reference size). */
  width: number;
  height: number;
  /**
   * Ask again for a slide image that failed, `ms` after each failed try, while its placeholder
   * shows (S32-retry). Given by the tablet page only; the audience window and preview never retry.
   */
  slideRetry?: SlideRetry;
}

export interface SlideRetry {
  ms: number;
  timers: Timers;
}

function Media({ src }: { src: string }) {
  return <img className="audience-media" src={src} alt="" draggable={false} />;
}

/**
 * One slide: its image, or the slide placeholder once the image fails (keyed by slide and source).
 * With `retry` (the tablet page), a hidden copy of the image is asked for `retry.ms` after each
 * failed try, one try at a time, and the slide is shown as soon as one loads (S32-retry).
 */
function Slide({ src, n, height, retry }: { src: string; n: number; height: number; retry?: SlideRetry }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [trying, setTrying] = useState(false);
  useEffect(() => {
    if (!failed || trying || !retry) return;
    const handle = retry.timers.set(() => {
      setAttempt((a) => a + 1);
      setTrying(true);
    }, retry.ms);
    return () => retry.timers.clear(handle);
  }, [failed, trying, retry]);
  if (failed) {
    return (
      <>
        <p className="audience-placeholder" data-slide-failed style={{ fontSize: `${height / AUDIENCE_TEXT_DIVISOR}px` }}>
          {fillMessage(userMessage("SLIDE-IMG"), { n })}
        </p>
        {trying && (
          <img
            key={attempt}
            data-slide-retry
            hidden
            src={src}
            alt=""
            onLoad={() => {
              setTrying(false);
              setFailed(false);
            }}
            onError={() => setTrying(false)}
          />
        )}
      </>
    );
  }
  return <img className="audience-media" src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
}

/** What the audience draws for the current slide: the sent cached copy, else the image's address. */
export function slideSource(payload: SlidesPayload): string {
  const { sources } = payload as SlidesPayload & { sources?: string[] };
  return sources?.[payload.index] ?? payload.images[payload.index];
}

const TEXT_SCROLLER = "[data-audience-text-scroller]";
const TEXT_COLUMN = "[data-audience-text-column]";

/**
 * Heights of the live text as laid out inside `root` (a rendered audience surface): the
 * viewport and the whole column. Null when no text is shown. Used to size scroll steps.
 */
export function measureText(root: Element | null): { viewport: number; content: number } | null {
  const scroller = root?.querySelector<HTMLElement>(TEXT_SCROLLER);
  const column = scroller?.querySelector<HTMLElement>(TEXT_COLUMN);
  if (!scroller || !column) return null;
  return { viewport: scroller.clientHeight, content: column.offsetHeight };
}

/**
 * The column is placed by CSS alone, so it stays right while fonts load: `top` moves it down by
 * scroll x the viewport height and `translateY` up by scroll x its own height, which together
 * scroll it by scroll x (content height - viewport height), the scroll range.
 * Exported for the host preview, which lays the live text out hidden while the audience is black
 * so scroll steps can still be measured (session 16).
 */
export function TextContent({ payload, width, height }: { payload: TextPayload; width: number; height: number }) {
  const fontSize = (height / AUDIENCE_TEXT_DIVISOR) * (payload.zoom / 100);
  const at = payload.scroll * 100;
  return (
    <div className="audience-text" data-audience-text-scroller>
      <div
        className={`audience-text__column ${PAGE_TEXT_CLASS}`}
        data-audience-text-column
        style={{
          fontSize: `${fontSize}px`,
          width: `${width * AUDIENCE_TEXT_COLUMN_SHARE}px`,
          marginLeft: "auto",
          marginRight: "auto",
          top: `${at}%`,
          transform: `translateY(${-at}%)`,
        }}
      >
        <SafeHtml html={payload.html} />
      </div>
    </div>
  );
}

function Live({ live, width, height, slideRetry }: { live: LiveContent; width: number; height: number; slideRetry?: SlideRetry }) {
  switch (live.kind) {
    case "slides": {
      const src = slideSource(live.payload);
      return <Slide key={`${live.payload.index}:${src}`} src={src} n={live.payload.index + 1} height={height} retry={slideRetry} />;
    }
    case "pdf":
      return <Media src={live.payload.pages[live.payload.page - 1]} />;
    case "image":
      return <Media src={live.payload.png} />;
    case "text":
      return <TextContent payload={live.payload} width={width} height={height} />;
    case "quran":
      return <QuranPage payload={live.payload} width={width} height={height} />;
  }
}

function Idle({ screen }: { screen: IdleScreen }) {
  if (screen === "none") return null;
  return (
    <div className="audience-plate" data-audience-plate>
      <img className={LOGO_BLEND_CLASS} src={PROGRAMME_LOGOS[screen]} alt="" draggable={false} />
    </div>
  );
}

export function AudienceRenderer({ view: given, width, height, parse = parseAudienceView, slideRetry }: AudienceRendererProps) {
  // Checked again here: whatever arrives, only a well-formed view of the five kinds is drawn.
  const view = parse(given, DEFAULT_IDLE);
  const style = { width: `${width}px`, height: `${height}px` };
  if (view && view.audience === "black") {
    return <div className="audience-screen" data-audience-screen="black" style={style} />;
  }
  if (view && view.audience === "live" && view.live) {
    return (
      <div className="audience-screen" data-audience-screen="live" data-audience-kind={view.live.kind} style={style}>
        <Live live={view.live} width={width} height={height} slideRetry={slideRetry} />
      </div>
    );
  }
  return (
    <div className="audience-screen" data-audience-screen="idle" style={style}>
      <Idle screen={view ? view.idleScreen : DEFAULT_IDLE} />
    </div>
  );
}

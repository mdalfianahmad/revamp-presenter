/**
 * Draws one audience view: idle, black, or the live content. A pure function of the view and
 * the surface size; the audience page and the host preview both use it, so the preview shows
 * exactly what the room sees (US-032-AC4). It never reads host state or config.
 *
 * - slides, pdf, image: one image centred on black, as large as fits, aspect ratio kept.
 * - text: the content in a centred column; base size = height / 45 x zoom.
 * - quran: placeholder (black) until the Quran session replaces `QuranPage`.
 * - idle: by `idleScreen`: `none` is black, otherwise the logo on a cream plate.
 */
import { seedConfig } from "../../config/seed";
import { PROGRAMME_LOGOS } from "../../nav/logos";
import { AUDIENCE_TEXT_COLUMN_SHARE, AUDIENCE_TEXT_DIVISOR } from "../../presenting/limits";
import type { IdleScreen } from "../../config/schema";
import type { AudienceView, LiveContent, QuranPayload, TextPayload } from "../../presenting/types";
import { parseAudienceView } from "../../presenting/validate";
import { SafeHtml } from "./SafeHtml";
import "./render.css";

/** Idle screen when no state has been published yet: the config default. */
const DEFAULT_IDLE = seedConfig().idle.screen;

export interface AudienceRendererProps {
  view: AudienceView | null;
  /** Size of the surface in CSS pixels (the audience window, or the preview's reference size). */
  width: number;
  height: number;
}

function Media({ src }: { src: string }) {
  return <img className="audience-media" src={src} alt="" draggable={false} />;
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
 */
function TextContent({ payload, width, height }: { payload: TextPayload; width: number; height: number }) {
  const fontSize = (height / AUDIENCE_TEXT_DIVISOR) * (payload.zoom / 100);
  const at = payload.scroll * 100;
  return (
    <div className="audience-text" data-audience-text-scroller>
      <div
        className="audience-text__column"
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

/** Placeholder for the `quran` kind; the Quran session replaces this component. */
function QuranPage(_props: { payload: QuranPayload; width: number; height: number }) {
  return null;
}

function Live({ live, width, height }: { live: LiveContent; width: number; height: number }) {
  switch (live.kind) {
    case "slides":
      return <Media src={live.payload.images[live.payload.index]} />;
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
      <img src={PROGRAMME_LOGOS[screen]} alt="" draggable={false} />
    </div>
  );
}

export function AudienceRenderer({ view: given, width, height }: AudienceRendererProps) {
  // Checked again here: whatever arrives, only a well-formed view of the five kinds is drawn.
  const view = parseAudienceView(given, DEFAULT_IDLE);
  const style = { width: `${width}px`, height: `${height}px` };
  if (view && view.audience === "black") {
    return <div className="audience-screen" data-audience-screen="black" style={style} />;
  }
  if (view && view.audience === "live" && view.live) {
    return (
      <div className="audience-screen" data-audience-screen="live" data-audience-kind={view.live.kind} style={style}>
        <Live live={view.live} width={width} height={height} />
      </div>
    );
  }
  return (
    <div className="audience-screen" data-audience-screen="idle" style={style}>
      <Idle screen={view ? view.idleScreen : DEFAULT_IDLE} />
    </div>
  );
}

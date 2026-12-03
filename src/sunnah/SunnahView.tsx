/**
 * The Sunnah view (US-037, UI-D5): sunnah.com in a separate native web surface drawn over this
 * view's area of the host window (SPIKES.md (b); `src-tauri/src/sunnah.rs`). The page only keeps
 * the surface where its area is, says when the site cannot be shown, and offers "Send to
 * screen", which starts the screenshot selection (US-028-AC7). Everything about the site comes
 * from config `sunnah.*`: its URL, the selectors to hide and the hosts it may go to.
 *
 * The surface is opened hidden and shown once its first page has loaded. It exists only while
 * this view is mounted (US-037-AC5).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import { userMessage } from "../log/errors";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import { useNav } from "../nav/NavProvider";
import type { SurfaceBounds, SunnahEvent } from "../platform/bridge";
import { usePresenting } from "../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../presenting/strings";
import { screenshotHub } from "../screenshot/hub";
import { isAllowedUrl } from "./hosts";
import { SUNNAH_STRINGS as S } from "./strings";
import { buildInjectScript } from "./stylesheet";
import "./sunnah.css";

export type SunnahPhase = "loading" | "ready" | "blocked";

function boundsOf(el: HTMLElement): SurfaceBounds {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

export function SunnahView() {
  const bridge = useHostBridge();
  const logger = useLogger();
  const nav = useNav();
  const { config } = useConfigState();
  const { url, allowedHosts, hideSelectors } = config.sunnah;
  const script = useMemo(() => buildInjectScript(hideSelectors), [hideSelectors]);
  const area = useRef<HTMLDivElement>(null);
  // A sunnah.url on a host that is not allowed is never opened (US-037-AC4).
  const [refused] = useState(() => !isAllowedUrl(url, allowedHosts));
  const [phase, setPhase] = useState<SunnahPhase>(refused ? "blocked" : "loading");
  const [message] = useState<string | null>(refused ? userMessage("SUNNAH-NAV") : null);
  /** While the screenshot flow holds the surface hidden, a finished load must not show it. */
  const suspended = useRef(false);
  const ready = useRef(false);
  const latestScript = useRef(script);
  useEffect(() => {
    latestScript.current = script;
  }, [script]);

  // Open the surface once per mount (URL and hosts as they are when the view opens).
  useEffect(() => {
    let live = true;
    let unlisten: (() => void) | undefined;
    ready.current = false;
    if (refused) {
      logger.report("SUNNAH-NAV", { url });
      return;
    }
    const onEvent = (event: SunnahEvent) => {
      if (!live) return;
      if (event.type === "blocked") {
        logger.report("SUNNAH-NAV", { url: event.url });
        return;
      }
      if (event.phase === "finished") {
        ready.current = true;
        setPhase("ready");
        if (!suspended.current) bridge.sunnahSetVisible(true).catch(() => undefined);
      }
    };
    bridge
      .onSunnahEvent(onEvent)
      .then((off) => {
        if (!live) return off();
        unlisten = off;
        const bounds = area.current ? boundsOf(area.current) : { x: 0, y: 0, width: 0, height: 0 };
        return bridge.sunnahOpen({ url, bounds, script: latestScript.current, allowedHosts: [...allowedHosts], visible: false });
      })
      .catch(() => undefined);
    return () => {
      live = false;
      unlisten?.();
      bridge.sunnahClose().catch(() => undefined);
    };
    // Opened once per visit; a config change reaches the surface below without a reopen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge]);

  // A new stylesheet applies from the next page load (US-037-AC3).
  const firstScript = useRef(true);
  useEffect(() => {
    if (firstScript.current) {
      firstScript.current = false;
      return;
    }
    bridge.sunnahSetScript(script).catch(() => undefined);
  }, [bridge, script]);

  // Keep the surface over the view area.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const update = () => bridge.sunnahSetBounds(boundsOf(el)).catch(() => undefined);
    window.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(el);
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [bridge]);

  // The screenshot flow hides the native surface before it draws its overlay (US-039-AC1).
  useEffect(
    () =>
      screenshotHub(bridge).setSurface({
        hide: async () => {
          suspended.current = true;
          await bridge.sunnahSetVisible(false);
        },
        show: async () => {
          suspended.current = false;
          if (ready.current) await bridge.sunnahSetVisible(true);
        },
      }),
    [bridge],
  );

  // "Send to screen" starts the screenshot selection; nothing is sent before an area is confirmed (US-028-AC7).
  const presenting = usePresenting();
  const { registerSend } = presenting;
  const startShot = useCallback(() => screenshotHub(bridge).start(), [bridge]);
  useEffect(() => registerSend(startShot), [registerSend, startShot]);

  return (
    <section className="sunnah-view" {...viewAttrs(nav.current)} data-sunnah-state={phase}>
      <div ref={area} className="sunnah-view__area" data-sunnah-area aria-label={S.area}>
        {phase === "loading" && <p className="sunnah-view__note">{S.loading}</p>}
        {message && (
          <div className="sunnah-view__failure">
            <p role="alert" className="sunnah-view__message" data-sunnah-message>
              {message}
            </p>
          </div>
        )}
      </div>
      <div className="sunnah-view__actions">
        <div className="send-to-screen" data-send-to-screen>
          <button type="button" className="send-to-screen__button" onClick={startShot}>
            {PRESENTING_STRINGS.send}
          </button>
        </div>
      </div>
    </section>
  );
}

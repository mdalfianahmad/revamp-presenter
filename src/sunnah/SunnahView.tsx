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
import { SUNNAH_LOAD_LIMIT_MS } from "./limits";
import { SUNNAH_STRINGS as S } from "./strings";
import { buildInjectScript } from "./stylesheet";
import "./sunnah.css";

export type SunnahPhase = "loading" | "ready" | "offline" | "failed" | "blocked";
type SunnahFailure = "SUNNAH-OFFLINE" | "SUNNAH-LOAD";

function boundsOf(el: HTMLElement): SurfaceBounds {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** A failed check of sunnah.url: no connection at all, or anything else (US-038-AC1, AC2). */
function failureOf(error: unknown): SunnahFailure {
  const text = error instanceof Error ? error.message : String(error);
  return text.startsWith("PAGE-OFFLINE") ? "SUNNAH-OFFLINE" : "SUNNAH-LOAD";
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
  const [failure, setFailure] = useState<SunnahFailure | null>(null);
  /** Each Retry is a new attempt: the surface is closed, sunnah.url checked again and reopened. */
  const [attempt, setAttempt] = useState(0);
  /** While the screenshot flow holds the surface hidden, a finished load must not show it. */
  const suspended = useRef(false);
  const ready = useRef(false);
  const latestScript = useRef(script);
  useEffect(() => {
    latestScript.current = script;
  }, [script]);

  // Per attempt: check that the site answers, then open the surface hidden; show it when its
  // page has loaded. A load not finished within the limit fails the attempt (US-038).
  useEffect(() => {
    if (refused) {
      if (attempt === 0) logger.report("SUNNAH-NAV", { url });
      return;
    }
    let live = true;
    let unlisten: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    ready.current = false;
    const stopTimer = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    // A failure only touches this view: the surface goes, the message shows (US-038-AC4).
    const fail = (code: SunnahFailure, at: string) => {
      if (!live) return;
      live = false;
      stopTimer();
      unlisten?.();
      unlisten = undefined;
      bridge.sunnahClose().catch(() => undefined);
      logger.report(code, { url: at });
      setFailure(code);
      setPhase(code === "SUNNAH-OFFLINE" ? "offline" : "failed");
    };
    const startTimer = (at: string) => {
      stopTimer();
      timer = setTimeout(() => fail("SUNNAH-LOAD", at), SUNNAH_LOAD_LIMIT_MS);
    };
    const onEvent = (event: SunnahEvent) => {
      if (!live) return;
      if (event.type === "blocked") {
        logger.report("SUNNAH-NAV", { url: event.url });
        return;
      }
      if (event.phase === "started") {
        startTimer(event.url);
        return;
      }
      stopTimer();
      ready.current = true;
      setPhase("ready");
      if (!suspended.current) bridge.sunnahSetVisible(true).catch(() => undefined);
    };
    const open = async () => {
      try {
        await bridge.fetchPage(url);
      } catch (e) {
        fail(failureOf(e), url);
        return;
      }
      if (!live) return;
      const off = await bridge.onSunnahEvent(onEvent);
      if (!live) return off();
      unlisten = off;
      startTimer(url);
      const bounds = area.current ? boundsOf(area.current) : { x: 0, y: 0, width: 0, height: 0 };
      await bridge.sunnahOpen({ url, bounds, script: latestScript.current, allowedHosts: [...allowedHosts], visible: false });
    };
    open().catch(() => fail("SUNNAH-LOAD", url));
    return () => {
      live = false;
      stopTimer();
      unlisten?.();
      bridge.sunnahClose().catch(() => undefined);
    };
    // Opened once per attempt; a config change reaches the surface below without a reopen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, attempt]);

  const retry = useCallback(() => {
    setFailure(null);
    setPhase("loading");
    setAttempt((n) => n + 1);
  }, []);
  const message = refused ? userMessage("SUNNAH-NAV") : failure ? userMessage(failure) : null;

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
            {failure && (
              <button type="button" className="sunnah-view__retry" data-sunnah-retry onClick={retry}>
                {S.retry}
              </button>
            )}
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

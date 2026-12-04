/**
 * One embedded-site view (session 8's Sunnah view, made generic in session 17 for Alfian's
 * "Resources" request of 4 December 2026): a remote site in the separate native web surface drawn
 * over this view's area of the host window (SPIKES.md (b); `src-tauri/src/sunnah.rs`, whose
 * commands take any URL, script and host list). The page only keeps the surface where its area is,
 * says when the site cannot be shown, and offers "Send to screen", which starts the screenshot
 * selection (US-028-AC7). Everything about the site comes from the profile's config block: its
 * URL, the selectors to hide and the hosts it may go to. Codes and wording come from the profile.
 *
 * The surface is opened hidden and shown once its first page has loaded. It exists only while
 * this view is mounted (US-037-AC5). Each profile keeps its own attribute and class prefix
 * (`data-<name>-state`, `<name>-view__area`, ...), so the Sunnah view's DOM is what it was.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import type { AppConfig } from "../config/schema";
import { userMessage, type ErrorCode } from "../log/errors";
import { useLogger } from "../log/react";
import { viewAttrs } from "../nav/attrs";
import { useNav } from "../nav/NavProvider";
import type { SurfaceBounds, SunnahEvent } from "../platform/bridge";
import { usePresenting } from "../presenting/PresentingProvider";
import { PRESENTING_STRINGS } from "../presenting/strings";
import { screenshotHub } from "../screenshot/hub";
import { isAllowedUrl } from "../sunnah/hosts";
import { buildInjectScript } from "../sunnah/stylesheet";
import "./embed.css";

export type EmbedPhase = "loading" | "ready" | "offline" | "failed" | "blocked";

/** What an embedded view shows: one config block shaped like `sunnah`. */
export interface EmbedSite {
  url: string;
  hideSelectors: string[];
  allowedHosts: string[];
}

export interface EmbedProfile {
  /** Attribute and class prefix, and the route name (`view:<name>`). */
  name: string;
  site(config: AppConfig): EmbedSite;
  codes: { nav: ErrorCode; offline: ErrorCode; load: ErrorCode };
  strings: { area: string; loading: string; retry: string };
  /** A page load not finished this long after it started has failed (US-038-AC2). */
  loadLimitMs: number;
}

type Failure = "offline" | "load";

function boundsOf(el: HTMLElement): SurfaceBounds {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

/** A failed check of the site URL: no connection at all, or anything else (US-038-AC1, AC2). */
function failureOf(error: unknown): Failure {
  const text = error instanceof Error ? error.message : String(error);
  return text.startsWith("PAGE-OFFLINE") ? "offline" : "load";
}

export function EmbedView({ profile }: { profile: EmbedProfile }) {
  const bridge = useHostBridge();
  const logger = useLogger();
  const nav = useNav();
  const { config } = useConfigState();
  const { url, allowedHosts, hideSelectors } = profile.site(config);
  const { codes, strings: S, name } = profile;
  const script = useMemo(() => buildInjectScript(hideSelectors), [hideSelectors]);
  const area = useRef<HTMLDivElement>(null);
  // A site URL on a host that is not allowed is never opened (US-037-AC4).
  const [refused] = useState(() => !isAllowedUrl(url, allowedHosts));
  const [phase, setPhase] = useState<EmbedPhase>(refused ? "blocked" : "loading");
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Each Retry is a new attempt: the surface is closed, the URL checked again and reopened. */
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
      if (attempt === 0) logger.report(codes.nav, { url });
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
    const fail = (kind: Failure, at: string) => {
      if (!live) return;
      live = false;
      stopTimer();
      unlisten?.();
      unlisten = undefined;
      bridge.sunnahClose().catch(() => undefined);
      logger.report(kind === "offline" ? codes.offline : codes.load, { url: at });
      setFailure(kind);
      setPhase(kind === "offline" ? "offline" : "failed");
    };
    const startTimer = (at: string) => {
      stopTimer();
      timer = setTimeout(() => fail("load", at), profile.loadLimitMs);
    };
    const onEvent = (event: SunnahEvent) => {
      if (!live) return;
      if (event.type === "blocked") {
        logger.report(codes.nav, { url: event.url });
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
    open().catch(() => fail("load", url));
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
  const message = refused ? userMessage(codes.nav) : failure ? userMessage(failure === "offline" ? codes.offline : codes.load) : null;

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

  const cls = (part = "") => `embed-view${part} ${name}-view${part}`;
  const data = (part: string) => `data-${name}-${part}`;
  return (
    <section className={cls()} {...viewAttrs(nav.current)} {...{ [data("state")]: phase }}>
      <div ref={area} className={cls("__area")} {...{ [data("area")]: "" }} aria-label={S.area}>
        {phase === "loading" && <p className={cls("__note")}>{S.loading}</p>}
        {message && (
          <div className={cls("__failure")}>
            <p role="alert" className={cls("__message")} {...{ [data("message")]: "" }}>
              {message}
            </p>
            {failure && (
              <button type="button" className={cls("__retry")} {...{ [data("retry")]: "" }} onClick={retry}>
                {S.retry}
              </button>
            )}
          </div>
        )}
      </div>
      <div className={cls("__actions")}>
        <div className="send-to-screen" data-send-to-screen>
          <button type="button" className="send-to-screen__button" onClick={startShot}>
            {PRESENTING_STRINGS.send}
          </button>
        </div>
      </div>
    </section>
  );
}

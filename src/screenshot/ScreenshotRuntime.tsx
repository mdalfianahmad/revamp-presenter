/**
 * The screenshot flow (US-039, US-028-AC7), mounted once in the host shell. Started by the rail's
 * Screenshot button or by "Send to screen" in the Sunnah view (through the hub). Order, always
 * (PRD 8.4): capture the window, hide the Sunnah surface, select on the frozen image, crop,
 * restore. The overlay is drawn only after the surface is hidden, so it is never over a live
 * native surface. Nothing here reaches presenting state except the final cropped PNG.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { Icon } from "../app/shell/icons";
import { registerSlot } from "../app/shell/slots";
import { useLogger } from "../log/react";
import { NAV_STRINGS } from "../nav/strings";
import type { WindowCapture } from "../platform/bridge";
import { usePresenting } from "../presenting/PresentingProvider";
import { cropRect, frozenLayout, isBigEnough, selectionFrom, type Point, type Rect } from "./crop";
import { screenshotHub, type NativeSurface } from "./hub";
import { cropPng, frozenUrl, releaseUrl } from "./image";
import { CANCEL_KEY, SCREENSHOT_STRINGS as S } from "./strings";
import "./screenshot.css";

/** The rail's Screenshot button (US-039-AC1). */
export function RailScreenshot() {
  const bridge = useHostBridge();
  return (
    <button type="button" className="rail__button" data-rail="screenshot" onClick={() => screenshotHub(bridge).start()}>
      <Icon name="screenshot" />
      {NAV_STRINGS.rail.screenshot}
    </button>
  );
}

registerSlot("railScreenshot", RailScreenshot);

interface Shot {
  capture: WindowCapture;
  url: string;
  surface: NativeSurface | null;
}

type Choice = "present" | "copy" | "cancel";

/** Space between the selection and its buttons, and the buttons' height (CSS px). */
const ACTIONS_GAP = 16;
const ACTIONS_HEIGHT = 44;

function Overlay({ shot, onChoose }: { shot: Shot; onChoose: (choice: Choice, selection: Rect | null) => void }) {
  const [drag, setDrag] = useState<{ start: Point; end: Point } | null>(null);
  const [chosen, setChosen] = useState<Rect | null>(null);
  const [working, setWorking] = useState(false);
  const view = () => ({ width: window.innerWidth, height: window.innerHeight });
  const layout = frozenLayout(shot.capture);

  // Esc discards, whatever the overlay is doing (US-039-AC4).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== CANCEL_KEY) return;
      e.preventDefault();
      e.stopPropagation();
      onChoose("cancel", null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onChoose]);

  // While dragging, follow the pointer anywhere in the window. The listeners are attached in the
  // mousedown itself, so a quick press and release is never missed.
  const detach = useRef<(() => void) | null>(null);
  useEffect(() => () => detach.current?.(), []);

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || working) return;
    e.preventDefault();
    detach.current?.();
    setChosen(null);
    const start = { x: e.clientX, y: e.clientY };
    setDrag({ start, end: start });
    const move = (m: MouseEvent) => setDrag({ start, end: { x: m.clientX, y: m.clientY } });
    const up = (m: MouseEvent) => {
      detach.current?.();
      const r = selectionFrom(start, { x: m.clientX, y: m.clientY }, view());
      setDrag(null);
      // Too small: ignored, the hint stays (US-039-AC5).
      setChosen(isBigEnough(r) ? r : null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    detach.current = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      detach.current = null;
    };
  };

  const shown = drag ? selectionFrom(drag.start, drag.end, view()) : chosen;
  const choose = (choice: Choice) => {
    setWorking(true);
    onChoose(choice, chosen);
  };
  let actionsTop = 0;
  if (chosen) {
    const below = chosen.y + chosen.height + ACTIONS_GAP;
    actionsTop = below + ACTIONS_HEIGHT <= view().height ? below : Math.max(ACTIONS_GAP, chosen.y - ACTIONS_GAP - ACTIONS_HEIGHT);
  }

  return (
    <div className="shot" data-shot-overlay data-shot-dim role="dialog" aria-modal="true" aria-label={S.overlayLabel} onMouseDown={onMouseDown}>
      <img
        className="shot__frozen"
        data-shot-frozen
        src={shot.url}
        alt=""
        draggable={false}
        style={{ left: `${layout.left}px`, top: `${layout.top}px`, width: `${layout.width}px`, height: `${layout.height}px` }}
      />
      <div className="shot__dim" />
      <div className="shot__hint" data-shot-hint>
        {S.hint}
      </div>
      {shown && (
        <div
          className="shot__selection"
          data-shot-selection
          style={{ left: `${shown.x}px`, top: `${shown.y}px`, width: `${shown.width}px`, height: `${shown.height}px` }}
        />
      )}
      {chosen && !drag && (
        <div className="shot__actions" data-shot-actions style={{ left: `${chosen.x}px`, top: `${actionsTop}px` }} onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" className="shot__button shot__button--primary" data-shot-action="present" disabled={working} onClick={() => choose("present")}>
            {S.present}
          </button>
          <button type="button" className="shot__button" data-shot-action="copy" disabled={working} onClick={() => choose("copy")}>
            {S.copy}
          </button>
          <button type="button" className="shot__button" data-shot-action="cancel" disabled={working} onClick={() => choose("cancel")}>
            {S.cancel}
          </button>
        </div>
      )}
    </div>
  );
}

export function ScreenshotRuntime() {
  const bridge = useHostBridge();
  const logger = useLogger();
  const { send } = usePresenting();
  const [shot, setShot] = useState<Shot | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** One flow at a time: a start while one runs is ignored. */
  const busy = useRef(false);

  useEffect(
    () =>
      screenshotHub(bridge).onStart(() => {
        if (busy.current) return;
        busy.current = true;
        setMessage(null);
        void (async () => {
          // 1. Capture first, while the window shows what the person sees (Sunnah surface included).
          let capture: WindowCapture;
          try {
            capture = await bridge.captureWindow();
          } catch {
            setMessage(logger.report("SHOT-CAPTURE"));
            busy.current = false;
            return;
          }
          // 2. Hide the native surface; only then may the overlay be drawn.
          const surface = screenshotHub(bridge).surface();
          try {
            await surface?.hide();
          } catch {
            await surface?.show().catch(() => undefined);
            setMessage(logger.report("SHOT-CAPTURE"));
            busy.current = false;
            return;
          }
          // 3. Select on the frozen image.
          setShot({ capture, url: await frozenUrl(capture.png), surface });
        })();
      }),
    [bridge, logger],
  );

  const onChoose = useCallback(
    (choice: Choice, selection: Rect | null) => {
      if (!shot) return;
      void (async () => {
        try {
          // 4. Crop (Present and Copy only); Cancel and Esc discard.
          if (choice !== "cancel" && selection) {
            const cut = await cropPng(shot.capture.png, cropRect(selection, shot.capture));
            if (choice === "present") {
              const problem = send({ kind: "image", payload: { png: cut.dataUrl }, title: S.title });
              if (problem) setMessage(problem);
            } else {
              await bridge.clipboardWritePng(cut.bytes).catch(() => setMessage(logger.report("SHOT-COPY")));
            }
          }
        } catch {
          setMessage(logger.report("SHOT-CAPTURE"));
        } finally {
          // 5. Restore, whatever happened.
          releaseUrl(shot.url);
          setShot(null);
          await shot.surface?.show().catch(() => undefined);
          busy.current = false;
        }
      })();
    },
    [shot, send, bridge, logger],
  );

  return (
    <>
      {shot && <Overlay shot={shot} onChoose={onChoose} />}
      {message && (
        <div className="shot-message" role="alert">
          <p className="shot-message__text" data-shot-message>
            {message}
          </p>
          <button type="button" className="shot-message__close" onClick={() => setMessage(null)}>
            {S.dismiss}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * The host window's presenting state: owns the reducer, publishes every change to the audience
 * through the bridge, and offers Send and the live controls to the host UI.
 *
 * On load it first reads the state the bridge holds (a reloaded host page keeps presenting),
 * then publishes. It publishes only when presenting state or the idle screen changes, never
 * because the host navigated (US-010-AC5).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import { useLogger } from "../log/react";
import { INITIAL_PRESENTING, presentingReducer, type PresentingAction } from "./reducer";
import { HostKeysContext, isTextField, routeKey, type HostKeyHandler, type HostKeyRegistry } from "./keys";
import { HOST_MIN_WINDOW } from "./limits";
import { measureLiveText } from "./metrics";
import { audienceCanExist, presentTarget, useSecondDisplay, useTabletsRunning } from "./screen";
import { createWheelDriver, isWheelIntent, routeWheel, wheelStep, wheelViewports, type WheelDriver } from "./wheel";
import type { AudienceView, LiveContent, PresentingState } from "./types";

export interface PresentingApi {
  state: PresentingState;
  /** What the audience is shown: the state plus the idle screen (the preview draws this). */
  view: AudienceView;
  /** An audience window can exist (second display or big-window option). */
  screenAvailable: boolean;
  /** Session 28 (US-054): no audience window can exist, and Send presents to the running tablet displays. */
  tabletsOnly: boolean;
  /** Send content; returns the message to show when nothing could be sent, else null. */
  send(content: LiveContent): string | null;
  /** Session 34: how many times content was sent in this window; a change means a new Send. */
  sends: number;
  /** True while the current view offers "Send to screen". */
  canSend: boolean;
  /** A view's "Send to screen" registers its press handler; returns the unregister function. */
  registerSend(press: () => void): () => void;
  /** Press the current view's "Send to screen" (the rail Present button). */
  pressSend(): void;
  /** Live controls (control bar, rail, presenting keyboard). */
  page(delta: 1 | -1): void;
  scroll(viewports: number): void;
  zoom(delta: 1 | -1): void;
  black(): void;
  stop(): void;
  toggleKeyboard(): void;
  /**
   * Session 16: a wheel or trackpad event over the live preview. Drives live text like the
   * presenting keys (see `wheel.ts`); returns true when it was used (the caller then cancels the
   * event's own scrolling).
   */
  wheel(e: { deltaY: number; deltaMode: number }): boolean;
  /** True while wheel input is waiting to be applied (shown on the preview as `data-wheel-busy`). */
  wheelBusy: boolean;
}

const Ctx = createContext<PresentingApi | null>(null);

export function PresentingProvider({ children }: { children: ReactNode }) {
  const bridge = useHostBridge();
  const logger = useLogger();
  const { config } = useConfigState();
  const secondDisplay = useSecondDisplay();
  const screenAvailable = audienceCanExist(secondDisplay, config.display.fallbackWindow);
  const target = presentTarget(screenAvailable, useTabletsRunning());
  const tabletsOnly = target === "tablets";
  const idleScreen = config.idle.screen;

  const [state, rawDispatch] = useReducer(presentingReducer, INITIAL_PRESENTING);
  const acted = useRef(false);
  const dispatch = useCallback((action: PresentingAction) => {
    acted.current = true;
    rawDispatch(action);
  }, []);

  // The host window can never be smaller than the layout needs (US-049-AC4).
  useEffect(() => {
    bridge.setMinWindowSize(HOST_MIN_WINDOW.width, HOST_MIN_WINDOW.height).catch(() => undefined);
  }, [bridge]);

  // Read the bridge's state once, then start publishing.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    bridge
      .requestPresenting()
      .then((current) => {
        if (live && !acted.current) rawDispatch({ type: "restore", state: current });
      })
      .catch(() => undefined)
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [bridge]);

  const last = useRef<{ state: PresentingState; idleScreen: string } | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (last.current && last.current.state === state && last.current.idleScreen === idleScreen) return;
    last.current = { state, idleScreen };
    const published: AudienceView = { ...state, idleScreen };
    bridge.publishPresenting(published).catch(() => undefined);
  }, [ready, state, idleScreen, bridge]);

  const [sends, setSends] = useState(0);
  const send = useCallback(
    (content: LiveContent): string | null => {
      if (target === "none") return logger.report("DISPLAY-NONE");
      // The reducer is told only that there is somewhere to present (a window or the tablets).
      dispatch({ type: "send", content, screenAvailable: true });
      setSends((n) => n + 1);
      return null;
    },
    [target, logger, dispatch],
  );

  // The "Send to screen" buttons on screen, most recent last.
  const senders = useRef<(() => void)[]>([]);
  const [canSend, setCanSend] = useState(false);
  const registerSend = useCallback((press: () => void) => {
    senders.current.push(press);
    setCanSend(true);
    return () => {
      senders.current = senders.current.filter((p) => p !== press);
      setCanSend(senders.current.length > 0);
    };
  }, []);
  const pressSend = useCallback(() => senders.current[senders.current.length - 1]?.(), []);

  const controls = useMemo(
    () => ({
      page: (delta: 1 | -1) => dispatch({ type: "page", delta }),
      scroll: (viewports: number) => dispatch({ type: "scroll", viewports, metrics: measureLiveText() }),
      zoom: (delta: 1 | -1) => dispatch({ type: "zoom", delta }),
      black: () => dispatch({ type: "black" }),
      stop: () => dispatch({ type: "stop" }),
      toggleKeyboard: () => dispatch({ type: "toggleKeyboard" }),
    }),
    [dispatch],
  );

  // The key router: one window listener, in the capture phase, ahead of every host listener.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const hostHandlers = useRef<HostKeyHandler[]>([]);
  const registry = useMemo<HostKeyRegistry>(
    () => ({
      register(handler) {
        hostHandlers.current.push(handler);
        return () => {
          hostHandlers.current = hostHandlers.current.filter((h) => h !== handler);
        };
      },
    }),
    [],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const route = routeKey(stateRef.current, e.key, isTextField(e.target));
      if (route.to === "input") return;
      if (route.to === "live") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (route.action?.type === "page") dispatch(route.action);
        if (route.action?.type === "scroll") dispatch({ ...route.action, metrics: measureLiveText() });
        return;
      }
      for (const handler of [...hostHandlers.current].reverse()) {
        if (handler(e) === true) {
          e.preventDefault();
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dispatch]);

  // Wheel and trackpad (session 16): summed per animation frame, at most one bounded step a frame.
  // Each step is worked out on the current state (`wheelStep`, the reducer itself) so the driver
  // learns at once when the text has reached its end and drops what it cannot follow.
  const wheelDriver = useRef<WheelDriver | null>(null);
  const [wheelBusy, setWheelBusy] = useState(false);
  useEffect(() => {
    const driver = createWheelDriver(
      (frame) => requestAnimationFrame(frame),
      (viewports) => {
        const current = stateRef.current;
        const metrics = measureLiveText();
        const { next, more } = wheelStep(current, viewports, metrics);
        if (next !== current) {
          // Rendered and published in this frame (S18): left to React's own task, a step could
          // be batched with the next frame's and reach the audience as one jump.
          flushSync(() => dispatch({ type: "wheel", viewports, metrics }));
          stateRef.current = next;
        }
        return more;
      },
      setWheelBusy,
    );
    wheelDriver.current = driver;
    return () => {
      driver.cancel();
      wheelDriver.current = null;
    };
  }, [dispatch]);
  const wheel = useCallback((e: { deltaY: number; deltaMode: number }) => {
    const driver = wheelDriver.current;
    if (!driver || !routeWheel(stateRef.current)) return false;
    driver.push(wheelViewports(e));
    return true;
  }, []);

  // Wheel intents the audience window passes on (US-001-AC3, its exception) go to the same driver.
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    bridge
      .onAudienceWheel((intent) => {
        if (active && isWheelIntent(intent)) wheel(intent);
      })
      .then((unsubscribe) => {
        if (active) stop = unsubscribe;
        else unsubscribe();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, [bridge, wheel]);

  const view = useMemo<AudienceView>(() => ({ ...state, idleScreen }), [state, idleScreen]);
  const api = useMemo<PresentingApi>(
    () => ({ state, view, screenAvailable, tabletsOnly, send, sends, canSend, registerSend, pressSend, ...controls, wheel, wheelBusy }),
    [state, view, screenAvailable, tabletsOnly, send, sends, canSend, registerSend, pressSend, controls, wheel, wheelBusy],
  );
  return (
    <Ctx.Provider value={api}>
      <HostKeysContext.Provider value={registry}>{children}</HostKeysContext.Provider>
    </Ctx.Provider>
  );
}

export function usePresenting(): PresentingApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("usePresenting needs a PresentingProvider");
  return api;
}

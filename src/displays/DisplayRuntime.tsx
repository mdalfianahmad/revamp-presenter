/**
 * Runs the audience window controller for the host window. Renders nothing.
 *
 * - Placement follows `display.target` and `display.fallbackWindow` live, with no restart.
 * - It tells presenting which kind of audience display exists (`setSecondDisplay`), so the status
 *   reads "No display" and Send refuses when there is none (US-028-AC8, US-036-AC2). It never
 *   changes presenting state itself.
 * - The person closing the fallback window is the one case that acts as Stop (US-035-AC3).
 * - When something is live and the fallback window is gone, the next Send opens it again.
 */
import { useEffect, useRef } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigState } from "../config/react";
import { detailFromError } from "../log/errors";
import { useLogger } from "../log/react";
import { usePresenting } from "../presenting/PresentingProvider";
import { setSecondDisplay } from "../presenting/screen";
import { createDisplayController, type DisplayConfig, type DisplayController } from "./controller";
import { systemScheduler, type Scheduler } from "./scheduler";

export function DisplayRuntime({ scheduler = systemScheduler }: { scheduler?: Scheduler }) {
  const bridge = useHostBridge();
  const logger = useLogger();
  const { config } = useConfigState();
  const { state, stop } = usePresenting();
  const settings: DisplayConfig = { target: config.display.target, fallbackWindow: config.display.fallbackWindow };

  const latest = useRef({ settings, stop, logger });
  useEffect(() => {
    latest.current = { settings, stop, logger };
  });
  const controller = useRef<DisplayController | null>(null);

  useEffect(() => {
    const c = createDisplayController({
      bridge,
      scheduler,
      config: latest.current.settings,
      onPlacement: (placement) => setSecondDisplay(placement.kind === "fullscreen"),
      onFallbackClosedByUser: () => latest.current.stop(),
      onError: (e) => latest.current.logger.report("DISPLAY-WINDOW", detailFromError(e)),
    });
    controller.current = c;
    void c.start();
    return () => {
      c.stop();
      if (controller.current === c) controller.current = null;
    };
  }, [bridge, scheduler]);

  useEffect(() => {
    void controller.current?.setConfig({ target: settings.target, fallbackWindow: settings.fallbackWindow });
  }, [settings.target, settings.fallbackWindow]);

  useEffect(() => {
    if (state.audience !== "idle") void controller.current?.ensureWindow();
  }, [state.audience]);

  return null;
}

import { useEffect, useState } from "react";
import { ConfigProvider, useConfigState } from "../../config/react";
import { loadConfigStore, type ConfigStore } from "../../config/store";
import { LoggerProvider } from "../../log/react";
import { createLogger } from "../../log/report";
import type { Clock } from "../../log/clock";
import { NavProvider } from "../../nav/NavProvider";
import type { HostBridge } from "../../platform/bridge";
import { PresentingProvider } from "../../presenting/PresentingProvider";
import { ControlBar } from "../../host/controlbar/ControlBar";
import { RailBlack, RailPresent } from "../../host/controlbar/RailButtons";
import { LivePanel, TopBarPreview, TopBarStatus } from "../../host/preview/LivePanel";
import { registerSlot } from "./slots";
import { BridgeProvider } from "./bridge-context";
import { Outlet } from "./Outlet";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";
import "./shell.css";
import { DisplayRuntime } from "../../displays/DisplayRuntime";
import { QuranRuntime } from "../../quran/QuranRuntime";
import { ScreenshotRuntime } from "../../screenshot/ScreenshotRuntime";
import { LifecycleRuntime } from "../../updates/LifecycleRuntime";
import { TabletRuntime } from "../../settings/cards/tablets/TabletRuntime";

// Session 3: the rail's Present/Stop and Black buttons, the live status and the audience preview.
registerSlot("railPresent", RailPresent);
registerSlot("railBlack", RailBlack);
registerSlot("status", TopBarStatus);
registerSlot("preview", TopBarPreview);
// Session 14: while live the preview and status move into a panel beside the view.
registerSlot("livePanel", LivePanel);

function Notice() {
  const { noticeMessage, notice } = useConfigState();
  if (!noticeMessage) return null;
  return (
    <div role="alert" className="notice" data-notice={notice ?? undefined}>
      {noticeMessage}
    </div>
  );
}

function Layout() {
  return (
    <div className="shell">
      <Rail />
      <div className="shell__main">
        <ControlBar />
        <DisplayRuntime />
        <TopBar />
        <Notice />
        <Outlet />
        <QuranRuntime />
        <ScreenshotRuntime />
        <LifecycleRuntime />
        <TabletRuntime />
      </div>
    </div>
  );
}

/**
 * One load per bridge, even when React runs the effect twice (StrictMode): a second load could
 * miss a damaged file that the first one already renamed (US-002-AC4).
 */
const loads = new WeakMap<HostBridge, Promise<ConfigStore>>();
function loadOnce(bridge: HostBridge, logger: ReturnType<typeof createLogger>): Promise<ConfigStore> {
  let p = loads.get(bridge);
  if (!p) {
    p = loadConfigStore(bridge, logger);
    loads.set(bridge, p);
  }
  return p;
}

export interface ShellAppProps {
  bridge: HostBridge;
  clock: Clock;
  /** Called once the config store is loaded (tests use it to edit config). */
  onReady?: (store: ConfigStore) => void;
}

/** The host window: loads the config, then shows the rail, top bar and the current view. */
export function ShellApp({ bridge, clock, onReady }: ShellAppProps) {
  const [store, setStore] = useState<ConfigStore | null>(null);
  const [logger] = useState(() => createLogger(bridge, clock));
  useEffect(() => {
    let live = true;
    loadOnce(bridge, logger).then((s) => {
      if (!live) return;
      setStore(s);
      onReady?.(s);
    });
    return () => {
      live = false;
    };
    // The bridge and logger are fixed for the life of the window.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!store) return null;
  return (
    <BridgeProvider bridge={bridge}>
      <ConfigProvider store={store}>
        <LoggerProvider logger={logger}>
          <PresentingProvider>
            <NavProvider>
              <Layout />
            </NavProvider>
          </PresentingProvider>
        </LoggerProvider>
      </ConfigProvider>
    </BridgeProvider>
  );
}

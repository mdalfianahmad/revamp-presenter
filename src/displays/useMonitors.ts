/** The connected monitors for the Settings card: read when it opens, then every 2 seconds. */
import { useEffect, useState } from "react";
import type { HostBridge } from "../platform/bridge";
import { MONITOR_POLL_MS } from "./limits";
import { systemScheduler, type Scheduler } from "./scheduler";
import type { MonitorReport } from "./types";

export function useMonitors(bridge: Pick<HostBridge, "listMonitors">, scheduler: Scheduler = systemScheduler): MonitorReport | null {
  const [found, setFound] = useState<MonitorReport | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => {
      bridge
        .listMonitors()
        .then((r) => live && setFound((was) => (JSON.stringify(was) === JSON.stringify(r) ? was : r)))
        .catch(() => undefined);
    };
    read();
    const stop = scheduler.every(MONITOR_POLL_MS, read);
    return () => {
      live = false;
      stop();
    };
  }, [bridge, scheduler]);
  return found;
}

/**
 * The remote status for a component of the host window: read once, then kept current from the
 * bridge's status events and, when a scheduler is given, by asking again on every tick (the laptop
 * joining a network sends no event, US-053-AC3).
 */
import { useEffect, useState } from "react";
import type { HostBridge, RemoteStatus } from "../../../platform/bridge";
import type { Scheduler } from "../../../displays/scheduler";

export function useRemoteStatus(bridge: HostBridge, poll?: { scheduler: Scheduler; ms: number }): RemoteStatus | null {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const scheduler = poll?.scheduler;
  const ms = poll?.ms;
  useEffect(() => {
    let active = true;
    let stopEvents: (() => void) | undefined;
    const take = (s: RemoteStatus) => {
      if (active) setStatus(s);
    };
    const ask = () => {
      bridge.remoteStatus().then(take, () => undefined);
    };
    bridge
      .onRemoteStatus(take)
      .then((unsubscribe) => {
        if (active) stopEvents = unsubscribe;
        else unsubscribe();
      })
      .catch(() => undefined);
    ask();
    const stopPoll = scheduler && ms ? scheduler.every(ms, ask) : undefined;
    return () => {
      active = false;
      stopEvents?.();
      stopPoll?.();
    };
  }, [bridge, scheduler, ms]);
  return status;
}

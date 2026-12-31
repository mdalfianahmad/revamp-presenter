/** Reads a view's website lists when it opens (US-060-AC6, US-061-AC3). */
import { useEffect, useState } from "react";
import { useHostBridge } from "../app/shell/bridge-context";
import { useConfigStore } from "../config/react";
import { useLogger } from "../log/react";
import { syncResources } from "./sync";

/** Read the lists at or below the node `within` once; the sentence to show when one could not be read. */
export function useWebsiteLists(within: string): string | null {
  const bridge = useHostBridge();
  const store = useConfigStore();
  const logger = useLogger();
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void syncResources({ bridge, store, logger }, within).then(({ message }) => live && setStale(message));
    return () => {
      live = false;
    };
  }, [bridge, store, logger, within]);
  return stale;
}

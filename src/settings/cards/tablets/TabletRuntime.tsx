/**
 * Applies the saved `remote` setting to the tablet server, through the bridge (US-053-AC1): once
 * when the app opens (only when tablet displays are on: the server is off until asked), then
 * whenever the switch, the port or the name is saved. Renders nothing. A stored port or name that
 * breaks the rules (a hand-edited file) is never sent: its default is used instead.
 *
 * It also tells presenting whether tablet displays are running (US-054), from the remote status.
 */
import { useEffect, useRef } from "react";
import { useHostBridge } from "../../../app/shell/bridge-context";
import { useConfigState } from "../../../config/react";
import { setTabletsRunning } from "../../../presenting/screen";
import { REMOTE_RULES, validName, validPort } from "./rules";
import { useRemoteStatus } from "./status";

export function TabletRuntime() {
  const bridge = useHostBridge();
  const { config } = useConfigState();
  const enabled = config.remote.enabled === true;
  const port = validPort(config.remote.port) ? config.remote.port : REMOTE_RULES.defaultPort;
  const name = validName(config.remote.name) ? config.remote.name : REMOTE_RULES.defaultName;

  const opened = useRef(false);
  useEffect(() => {
    const atOpen = !opened.current;
    opened.current = true;
    if (atOpen && !enabled) return;
    bridge.remoteApply({ enabled, port, name }).catch(() => undefined);
  }, [bridge, enabled, port, name]);

  const running = useRemoteStatus(bridge)?.running === true;
  useEffect(() => {
    setTabletsRunning(running);
  }, [running]);
  useEffect(() => () => setTabletsRunning(false), []);

  return null;
}

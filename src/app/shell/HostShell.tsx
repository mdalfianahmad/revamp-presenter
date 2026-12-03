import { getHostBridge } from "../../platform";
import { systemClock } from "../../log/clock";
import { ShellApp } from "./ShellApp";

/** The component registered as the `home` route: the whole host window. */
export function HostShell() {
  return <ShellApp bridge={getHostBridge()} clock={systemClock} />;
}

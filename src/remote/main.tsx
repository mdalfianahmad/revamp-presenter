/**
 * Tablet page entry (remote.html), served to tablets by the tablet server (PRD area K, US-052).
 * It runs in a plain browser: no Tauri, no host bridge. The one bridge it gets reads the stream
 * and has no method that sends anything (`src/platform/remote.ts`).
 */
import { createRoot } from "react-dom/client";
import { createRemoteBridge } from "../platform/remote";
import { browserEnv } from "./env";
import { REMOTE_PAGE } from "./limits";
import { TabletApp } from "./TabletApp";
import "./fonts.css";
import "../styles/tokens.css";

const el = document.getElementById("root");
if (el) {
  const env = browserEnv();
  const bridge = createRemoteBridge({ streamPath: REMOTE_PAGE.streamPath, retryMs: REMOTE_PAGE.retryMs, timers: env.timers });
  createRoot(el).render(<TabletApp bridge={bridge} env={env} />);
  // Read by the browser tests to know the page's script ran.
  document.documentElement.dataset.remoteShell = "ready";
}

/**
 * Host layout fixture (US-049): the real host shell (rail, control bar, top bar, status, preview,
 * outlet) on the in-memory bridge, plus ONE fixture content view registered as `view:page` that
 * offers the real "Send to screen" and the real host text column. Content views are built by
 * later sessions; this page lets the layout be measured with a Send button on screen.
 * Built with the app's own Vite config (`npm run build:contract`); never part of the app bundle.
 */
import { createRoot } from "react-dom/client";
import { routes } from "../../../src/app/routes";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import { systemClock } from "../../../src/log/clock";
import { viewAttrs } from "../../../src/nav/attrs";
import { useNav } from "../../../src/nav/NavProvider";
import { createMemoryBridge } from "../../../src/platform/memory";
import { HostTextColumn } from "../../../src/presenting/HostTextColumn";
import { SendToScreen } from "../../../src/presenting/SendToScreen";
import type { LiveContent } from "../../../src/presenting/types";
import "../../../src/styles/index.css";

const CONTENT: LiveContent = { kind: "text", title: "Fixture text", payload: { html: "<p>Fixture</p>", zoom: 160, scroll: 0 } };

function FixturePageView() {
  const nav = useNav();
  return (
    <section {...viewAttrs(nav.current)} style={{ flex: 1, overflow: "auto", padding: "26px 40px", display: "flex", flexDirection: "column", gap: 16 }}>
      <SendToScreen content={() => CONTENT} />
      <HostTextColumn>Fixture text column.</HostTextColumn>
    </section>
  );
}

// Session 5: the app now registers its own `view:page`; the fixture view goes first so it wins.
routes.unshift({ id: "view:page", component: FixturePageView });

const seed = (window as unknown as { __REVAMP_MEMORY_SEED__?: unknown }).__REVAMP_MEMORY_SEED__ ?? null;
const mem = createMemoryBridge(seed);
const el = document.getElementById("root");
if (el) createRoot(el).render(<ShellApp bridge={mem.host} clock={systemClock} />);

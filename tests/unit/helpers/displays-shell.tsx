// Test helper: the real providers of the host shell (bridge, config, logger, presenting) with the
// displays runtime and the real status dot, on the in-memory bridge. A small test panel sends a
// fixture slide show. (`ShellApp` has no place to mount the runtime; see NOTES.md session 4.)
import { act, render, waitFor } from "@testing-library/react";
import { Fragment, StrictMode } from "react";
import { expect } from "vitest";
import { BridgeProvider } from "../../../src/app/shell/bridge-context";
import { ConfigProvider } from "../../../src/config/react";
import type { AppConfig } from "../../../src/config/schema";
import { loadConfigStore, type ConfigStore } from "../../../src/config/store";
import { DisplayRuntime } from "../../../src/displays/DisplayRuntime";
import type { MonitorReport } from "../../../src/displays/types";
import { StatusDot } from "../../../src/host/preview/StatusDot";
import { LoggerProvider } from "../../../src/log/react";
import { createLogger } from "../../../src/log/report";
import { createMemoryBridge, type MemoryBridge } from "../../../src/platform/memory";
import { PresentingProvider, usePresenting } from "../../../src/presenting/PresentingProvider";
import { setSecondDisplay } from "../../../src/presenting/screen";
import { configText, FIXED_CLOCK } from "./render-shell";
import { fakeScheduler } from "./displays";
import { fixture } from "./presenting";

let sendResult: string | null = null;
export const lastSendMessage = () => sendResult;

function Panel() {
  const p = usePresenting();
  return (
    <div>
      <button type="button" onClick={() => (sendResult = p.send(fixture("slides")))}>
        test send
      </button>
      <button type="button" onClick={() => p.page(1)}>
        test next
      </button>
      <span data-test-audience>{p.state.audience}</span>
      <span data-test-slide>{p.state.live?.kind === "slides" ? p.state.live.payload.index : "-"}</span>
    </div>
  );
}

export async function renderDisplays(
  options: { monitors: MonitorReport; edit?: (c: AppConfig) => void; audienceApplyDelayMs?: number; strict?: boolean },
) {
  setSecondDisplay(true); // the module default, as at app start
  sendResult = null;
  const mem: MemoryBridge = createMemoryBridge(null, {
    files: { "config.json": configText(options.edit) },
    monitors: options.monitors,
    audienceApplyDelayMs: options.audienceApplyDelayMs,
  });
  const logger = createLogger(mem.host, FIXED_CLOCK);
  const store: ConfigStore = await loadConfigStore(mem.host, logger);
  const clock = fakeScheduler();
  const Wrap = options.strict ? StrictMode : Fragment;
  const utils = render(
    <Wrap>
    <BridgeProvider bridge={mem.host}>
      <ConfigProvider store={store}>
        <LoggerProvider logger={logger}>
          <PresentingProvider>
            <DisplayRuntime scheduler={clock.scheduler} />
            <StatusDot />
            <Panel />
          </PresentingProvider>
        </LoggerProvider>
      </ConfigProvider>
    </BridgeProvider>
    </Wrap>,
  );
  // The runtime places once on start.
  await waitFor(() => expect(mem.audienceApplied().length + mem.monitorReads()).toBeGreaterThan(0));
  await settle();
  return { mem, store, clock, logger, ...utils };
}

/** Let queued promise work finish inside act. */
export async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
  });
}

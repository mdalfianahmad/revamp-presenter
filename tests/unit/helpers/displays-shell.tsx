// Test helper: the SHIPPED host shell (`ShellApp`, the component the host page's `home` route
// mounts through `HostShell`) on the in-memory bridge, with a given monitor list. Nothing of the
// displays area is composed here: whatever polls, places or falls back must come from the shell
// itself. Polling runs on the real `setInterval` of the system scheduler; the tests fake only
// `setInterval`/`clearInterval` so they can move time by 2 s at once.
//
// Sending needs a content view, and content views belong to later sessions (5, 7). Session 3's
// fixture views (`registerFixtureViews`, the real `SendToScreen` inside a route registered as
// `view:page`) stand in for that view only; the shell, its providers, the control bar, the
// status and the displays runtime are the shipped ones.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { expect, vi } from "vitest";
import { ShellApp } from "../../../src/app/shell/ShellApp";
import type { AppConfig } from "../../../src/config/schema";
import type { ConfigStore } from "../../../src/config/store";
import type { MonitorReport } from "../../../src/displays/types";
import { createMemoryBridge, type MemoryBridge } from "../../../src/platform/memory";
import { setSecondDisplay } from "../../../src/presenting/screen";
import type { AudienceView } from "../../../src/presenting/types";
import { configText, FIXED_CLOCK } from "./render-shell";
import { registerFixtureViews, resetFixtures } from "./presenting-shell";

export async function renderShippedShell(options: {
  monitors: MonitorReport;
  edit?: (c: AppConfig) => void;
  audienceApplyDelayMs?: number;
  strict?: boolean;
}) {
  setSecondDisplay(true); // the module default, as at app start
  resetFixtures();
  registerFixtureViews();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const mem: MemoryBridge = createMemoryBridge(null, {
    files: { "config.json": configText(options.edit) },
    monitors: options.monitors,
    audienceApplyDelayMs: options.audienceApplyDelayMs,
  });
  let store: ConfigStore | undefined;
  const shell = <ShellApp bridge={mem.host} clock={FIXED_CLOCK} onReady={(s) => (store = s)} />;
  const utils = render(options.strict ? <StrictMode>{shell}</StrictMode> : shell);
  await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
  await settle();
  return { mem, store: () => store!, ...utils };
}

/** Let queued promise work finish inside act. */
export async function settle() {
  await act(async () => {
    for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0));
  });
}

/** Move the faked interval clock forward (the 2 s monitor poll), then let the work finish. */
export async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await settle();
}

/** The live polls: intervals registered and not cleared. */
export const pollers = () => vi.getTimerCount();

export const status = () => document.querySelector("[data-status]")?.textContent;
export const published = (mem: MemoryBridge) => mem.snapshot() as AudienceView;
export const slideIndex = (mem: MemoryBridge) => {
  const live = published(mem).live;
  return live?.kind === "slides" ? live.payload.index : null;
};
export const sendError = () => document.querySelector(".send-to-screen__error")?.textContent ?? null;

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

/** Open the CLASS page "Doa after class" (the fixture view) and press the real Send to screen. */
export async function openAndSend() {
  if (!document.querySelector("[data-send-to-screen]")) {
    press("REVAMP");
    press("CLASS");
    press("Doa after class");
  }
  press("Send to screen");
  await settle();
}

/** The control bar's real Next button. */
export async function next() {
  press("Next");
  await settle();
}

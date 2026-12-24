// @vitest-environment jsdom
// S33-lag: the real Tauri bridge (src/platform/tauri.ts) over a stand-in for the native side that does
// what `presenting_publish` does; and what a tablet no longer does twice.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";

const native = vi.hoisted(() => ({
  state: null as unknown,
  listeners: [] as ((e: { payload: unknown }) => void)[],
  sent: [] as { state: unknown; kept?: string[] }[],
  refuseSteps: false,
}));
vi.mock("@tauri-apps/api/core", () => ({
  Channel: class {},
  invoke: async (cmd: string, args: { state: unknown; kept?: string[] }) => {
    if (cmd === "presenting_get") return structuredClone(native.state);
    if (cmd !== "presenting_publish") return undefined;
    // Exactly what crosses the process border: JSON.
    const { state, kept } = JSON.parse(JSON.stringify(args)) as { state: never; kept?: string[] };
    native.sent.push({ state, kept });
    if (kept && native.refuseSteps) throw new Error("PRESENTING-BASE");
    native.state = kept ? fillKept(native.state, { state, kept }) : state;
    for (const l of native.listeners) l({ payload: kept ? { state, kept } : state });
  },
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_: string, l: (e: { payload: unknown }) => void) => {
    native.listeners.push(l);
    return () => (native.listeners = native.listeners.filter((x) => x !== l));
  },
}));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({}), Window: class {} }));

import { fillKept } from "../../src/platform/step";
import { createTauriAudienceBridge, createTauriHostBridge } from "../../src/platform/tauri";
import { INITIAL_PRESENTING, presentingReducer, type PresentingAction } from "../../src/presenting/reducer";
import { SafeHtml } from "../../src/audience/render/SafeHtml";
import { browserEnv } from "../../src/remote/env";

beforeEach(() => Object.assign(native, { state: null, listeners: [], sent: [], refuseSteps: false }));

const pages = Array.from({ length: 438 }, (_, i) => `data:image/jpeg;base64,${String(i).padStart(4, "0").repeat(500)}`);
const SEND: PresentingAction = { type: "send", screenAvailable: true, content: { kind: "pdf", title: "P", payload: { slot: "remind", pageCount: 438, page: 1, pages } } };

describe("S33 wiring", () => {
  for (const refuse of [false, true]) {
    test(`S33: the audience window has the host's exact state after every action on a 438-page PDF${refuse ? ", even when every step is refused" : ""}`, async () => {
      native.refuseSteps = refuse;
      const host = createTauriHostBridge();
      const seen: unknown[] = [];
      await createTauriAudienceBridge().onPresenting((s) => seen.push(s));
      let state = INITIAL_PRESENTING;
      const next: PresentingAction = { type: "page", delta: 1 };
      const actions: PresentingAction[] = [SEND, next, next, { type: "black" }, { type: "black" }, { type: "toggleKeyboard" }, SEND, next, { type: "stop" }, SEND, next];
      const states = actions.map((a) => (state = presentingReducer(state, a)));
      // Pressed faster than any of them is answered.
      await Promise.all(states.map((s) => host.publishPresenting(s)));
      expect(seen).toEqual(states);
      const whole = native.sent.filter((s) => !s.kept).length;
      if (!refuse) expect(whole).toBe(4); // three Sends and the Stop
    });
  }

  test("S33: an audience window reloaded in the middle shows the current page at the next page turn", async () => {
    const host = createTauriHostBridge();
    const live = presentingReducer(INITIAL_PRESENTING, SEND);
    const turned = presentingReducer(live, { type: "page", delta: 1 });
    await host.publishPresenting(live);
    const seen: unknown[] = [];
    await createTauriAudienceBridge().onPresenting((s) => seen.push(s));
    await host.publishPresenting(turned);
    await vi.waitFor(() => expect(seen).toEqual([turned]));
  });

  test("S33: scrolling does not parse the page's text again", () => {
    const parse = vi.spyOn(DOMParser.prototype, "parseFromString");
    const { rerender, container } = render(<div style={{ top: 0 }}><SafeHtml html="<p>بِسْمِ</p>" /></div>);
    rerender(<div style={{ top: 1 }}><SafeHtml html="<p>بِسْمِ</p>" /></div>);
    expect(parse).toHaveBeenCalledTimes(1);
    rerender(<div><SafeHtml html="<p>b</p>" /></div>);
    expect(container.textContent).toBe("b");
    parse.mockRestore();
  });

  test("S33: an image let go of is no longer asked for, so pages flipped past do not hold up the one shown", () => {
    const made: HTMLImageElement[] = [];
    const Real = window.Image;
    vi.stubGlobal("Image", function () { const i = new Real(); made.push(i); return i; });
    const held = browserEnv().loadImage("/asset/x");
    expect(made[0].getAttribute("src")).toBe("/asset/x");
    held.release();
    expect(made[0].hasAttribute("src")).toBe(false);
    vi.unstubAllGlobals();
  });
});

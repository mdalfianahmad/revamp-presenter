// @vitest-environment jsdom
// US-039 screenshot a selected area (and US-028-AC7), on the shipped host shell with the in-memory
// bridge. The canvas work (`src/screenshot/image.ts`) is replaced here by a stand-in that records
// what it was asked to cut; the real cut runs in both engines in
// `tests/contract/us-039-canvas-crop.spec.ts`. jsdom's window is 1024x768.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { WindowCapture } from "../../src/platform/bridge";
import { act, fireEvent, openSunnah, railButton, renderSunnahShell, waitFor, waitSunnah } from "./helpers/sunnah-shell";

const cuts: Array<{ png: number[]; rect: { x: number; y: number; width: number; height: number } }> = [];
const released: string[] = [];

vi.mock("../../src/screenshot/image", () => ({
  frozenUrl: async (png: Uint8Array) => `blob:frozen-${png.length}`,
  releaseUrl: (url: string) => void released.push(url),
  cropPng: async (png: Uint8Array, rect: { x: number; y: number; width: number; height: number }) => {
    cuts.push({ png: Array.from(png), rect });
    return { dataUrl: `data:image/png;base64,CUT${rect.width}x${rect.height}`, bytes: new Uint8Array([9, rect.width % 256, rect.height % 256]), width: rect.width, height: rect.height };
  },
}));

const HINT = "Drag to select · Esc to cancel";
const CAPTURE_FAILED = "Could not capture the window. On Mac, allow Screen Recording for Revamp Presenter in System Settings. Code SHOT-CAPTURE.";
const T0 = "2026-12-03T10:00:00.000Z";

/** The whole window at scale 2 with a 28 px title bar above the page (as `xcap` gives it). */
const CAPTURE: WindowCapture = {
  png: new Uint8Array([137, 80, 78, 71]),
  scale: 2,
  image: { width: 2048, height: 1592 },
  outer: { x: 100, y: 50 },
  inner: { x: 100, y: 106, width: 2048, height: 1536 },
};

const overlay = () => document.querySelector("[data-shot-overlay]") as HTMLElement | null;
const hint = () => document.querySelector("[data-shot-hint]")?.textContent ?? null;
const selection = () => document.querySelector("[data-shot-selection]") as HTMLElement | null;
const actions = () => document.querySelector("[data-shot-actions]") as HTMLElement | null;
const action = (name: "present" | "copy" | "cancel") => document.querySelector(`[data-shot-action="${name}"]`) as HTMLButtonElement;
const shotMessage = () => document.querySelector("[data-shot-message]")?.textContent ?? null;

function drag(from: [number, number], to: [number, number]) {
  const o = overlay()!;
  fireEvent.mouseDown(o, { clientX: from[0], clientY: from[1], button: 0 });
  fireEvent.mouseMove(window, { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2 });
  fireEvent.mouseMove(window, { clientX: to[0], clientY: to[1] });
  fireEvent.mouseUp(window, { clientX: to[0], clientY: to[1] });
}

/**
 * Synchronisation only (orchestrator ruling E2). The shell starts listening for the Sunnah
 * view's Send to screen in an effect, and the overlay starts listening for Esc in an effect; React can
 * run both after the commit that draws the view or the overlay. Under full-suite load a click or an
 * Esc in that gap was lost (no overlay, or an overlay that stayed). Both are waited for through the
 * window's keydown listeners: the shell's key router (PresentingProvider, an ancestor of the
 * screenshot runtime, so its effect runs after the runtime's in the same pass) and the overlay's
 * Esc listener are the only keydown listeners added on the window in capture.
 */
let windowListeners: { mock: { calls: unknown[][] } };
const keydownListeners = () => windowListeners.mock.calls.filter(([type, , capture]) => type === "keydown" && capture === true).length;
const shellListening = () => waitFor(() => expect(keydownListeners()).toBeGreaterThan(0));

const sendButton = () => document.querySelector('[data-view="sunnah"] [data-send-to-screen] button') as HTMLButtonElement;

/** The only start (30 December 2026: the rail's Screenshot button is gone): Send to screen in the Sunnah view. */
async function openReadySunnah() {
  if (!sendButton()) openSunnah();
  await waitSunnah("ready");
  await waitFor(() => expect(sendButton().disabled).toBe(false));
}

async function startShot() {
  await openReadySunnah();
  await shellListening();
  const before = keydownListeners();
  fireEvent.click(sendButton());
  await waitFor(() => expect(overlay()).not.toBeNull());
  await waitFor(() => expect(keydownListeners()).toBeGreaterThan(before));
}

beforeEach(() => {
  cuts.length = 0;
  released.length = 0;
  windowListeners = vi.spyOn(window, "addEventListener");
});
afterEach(() => vi.restoreAllMocks());

describe("US-039 screenshot a selected area", () => {
  test("US-039-AC1: Send to screen in the Sunnah view captures the host window first, hides the Sunnah surface, then shows the frozen image under a dimmed overlay with the hint", async () => {
    // At the moment of each call: was the overlay already drawn?
    const seen: string[] = [];
    const { mem } = await renderSunnahShell({
      memory: { capture: CAPTURE },
      override: (host) => ({
        captureWindow: () => (seen.push(`capture overlay=${!!overlay()}`), host.captureWindow()),
        sunnahSetVisible: (v) => (seen.push(`visible:${v} overlay=${!!overlay()}`), host.sunnahSetVisible(v)),
      }),
    });
    openSunnah();
    await waitSunnah("ready");
    seen.length = 0;
    await startShot();
    expect(seen).toEqual(["capture overlay=false", "visible:false overlay=false"]);
    expect(mem.sunnahSurface()!.visible).toBe(false);
    expect(hint()).toBe(HINT);
    expect(overlay()!.hasAttribute("data-shot-dim")).toBe(true);
    const frozen = document.querySelector("[data-shot-frozen]") as HTMLImageElement;
    expect(frozen.getAttribute("src")).toBe(`blob:frozen-${CAPTURE.png.length}`);
    // Full window: the page part of the capture sits under the page (28 px frame above it).
    expect([frozen.style.left, frozen.style.top, frozen.style.width, frozen.style.height]).toEqual(["0px", "-28px", "1024px", "796px"]);
    // The host view underneath is untouched.
    expect(document.querySelector('[data-view="sunnah"]')).not.toBeNull();
  });

  test("US-039-AC1: the rail has no Screenshot button; the selection starts from the Sunnah view only", async () => {
    await renderSunnahShell({ memory: { capture: CAPTURE } });
    expect(railButton("screenshot")).toBeNull();
    openSunnah();
    await waitSunnah("ready");
    expect(railButton("screenshot")).toBeNull();
    expect(sendButton()).not.toBeNull();
  });

  test("US-039-AC2: dragging draws the selection; releasing shows Present, Copy and Cancel beside it", async () => {
    await renderSunnahShell({ memory: { capture: CAPTURE } });
    await startShot();
    const o = overlay()!;
    fireEvent.mouseDown(o, { clientX: 300, clientY: 250, button: 0 });
    fireEvent.mouseMove(window, { clientX: 600, clientY: 400 });
    const box = selection()!;
    expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(["300px", "250px", "300px", "150px"]);
    expect(actions()).toBeNull();
    fireEvent.mouseMove(window, { clientX: 940, clientY: 510 });
    fireEvent.mouseUp(window, { clientX: 940, clientY: 510 });
    expect([selection()!.style.width, selection()!.style.height]).toEqual(["640px", "260px"]);
    expect(Array.from(actions()!.querySelectorAll("button"), (b) => b.textContent)).toEqual(["Present", "Copy", "Cancel"]);
    // Beside the selection: just below its left edge.
    expect(actions()!.style.left).toBe("300px");
    expect(parseFloat(actions()!.style.top)).toBeGreaterThan(510);
  });

  test("US-039-AC2: a quick drag whose events all arrive in one go is still seen (no event missed)", async () => {
    await renderSunnahShell({ memory: { capture: CAPTURE } });
    await startShot();
    const o = overlay()!;
    const at = (type: string, x: number, y: number) => new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
    act(() => {
      o.dispatchEvent(at("mousedown", 300, 250));
      window.dispatchEvent(at("mousemove", 500, 300));
      window.dispatchEvent(at("mouseup", 600, 400));
    });
    expect([selection()!.style.width, selection()!.style.height]).toEqual(["300px", "150px"]);
    expect(actions()).not.toBeNull();
  });

  test("US-039-AC2: a drag from bottom right to top left selects the same area", async () => {
    await renderSunnahShell({ memory: { capture: CAPTURE } });
    await startShot();
    drag([940, 510], [300, 250]);
    expect([selection()!.style.left, selection()!.style.top, selection()!.style.width, selection()!.style.height]).toEqual(["300px", "250px", "640px", "260px"]);
  });

  test("US-039-AC4: Present sends kind image with the crop, restores the Sunnah surface and leaves the view as it was", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    await startShot();
    drag([300, 250], [940, 510]);
    await act(async () => void fireEvent.click(action("present")));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(cuts).toEqual([{ png: Array.from(CAPTURE.png), rect: { x: 600, y: 556, width: 1280, height: 520 } }]);
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "image", payload: { png: "data:image/png;base64,CUT1280x520" } } }));
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(mem.platformCalls().slice(-1)).toEqual(["sunnahSetVisible:true"]);
    expect(document.querySelector('[data-view="sunnah"]')).not.toBeNull();
    expect(mem.clipboardPngs()).toEqual([]);
    expect(released).toEqual([`blob:frozen-${CAPTURE.png.length}`]);
  });

  test("US-039-AC4: Copy puts the crop on the clipboard as PNG, sends nothing and restores the surface", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    await startShot();
    drag([10, 20], [110, 70]);
    await act(async () => void fireEvent.click(action("copy")));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(cuts.map((c) => c.rect)).toEqual([{ x: 20, y: 96, width: 200, height: 100 }]);
    expect(mem.clipboardPngs()).toEqual([new Uint8Array([9, 200, 100])]);
    expect(mem.snapshot()).toEqual(before);
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(shotMessage()).toBeNull();
  });

  test("US-039-AC4: Cancel discards the selection, sends and copies nothing, and restores the surface", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    await startShot();
    drag([300, 250], [940, 510]);
    await act(async () => void fireEvent.click(action("cancel")));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(cuts).toEqual([]);
    expect(mem.clipboardPngs()).toEqual([]);
    expect(mem.snapshot()).toEqual(before);
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(document.querySelector('[data-view="sunnah"]')).not.toBeNull();
  });

  test("US-039-AC4: Esc discards it too, with or without a selection, and restores the surface", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    await startShot();
    drag([300, 250], [940, 510]);
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(mem.sunnahSurface()!.visible).toBe(true);
    await startShot();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(cuts).toEqual([]);
    expect(mem.sunnahSurface()!.visible).toBe(true);
  });

  test("US-039-AC4: a clipboard that refuses the image says so, and the surface is still restored", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    mem.failNextClipboardWrite();
    await startShot();
    drag([300, 250], [940, 510]);
    await act(async () => void fireEvent.click(action("copy")));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(shotMessage()).toBe("Could not copy the selection. Code SHOT-COPY.");
    expect(mem.clipboardPngs()).toEqual([]);
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(mem.logLines()).toEqual([`${T0} SHOT-COPY`]);
  });

  test("US-039-AC5: a selection smaller than 10x10 px is ignored and the hint stays; a real one afterwards works", async () => {
    await renderSunnahShell({ memory: { capture: CAPTURE } });
    await startShot();
    drag([300, 250], [309, 400]);
    expect(actions()).toBeNull();
    expect(selection()).toBeNull();
    expect(hint()).toBe(HINT);
    drag([300, 250], [600, 259]);
    expect(actions()).toBeNull();
    expect(hint()).toBe(HINT);
    drag([300, 250], [310, 260]);
    expect(actions()).not.toBeNull();
  });

  test("US-039-AC6: while selecting, nothing of the overlay or the frozen image reaches audience state; only the final crop does", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    const publishes = mem.mutations.length;
    await startShot();
    drag([300, 250], [940, 510]);
    expect(mem.snapshot()).toEqual(before);
    expect(mem.mutations.length).toBe(publishes);
    await act(async () => void fireEvent.click(action("present")));
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ live: { kind: "image" } }));
    const after = mem.snapshot() as { live: unknown };
    expect(after.live).toEqual({ kind: "image", payload: { png: "data:image/png;base64,CUT1280x520" }, title: expect.any(String) });
    const text = JSON.stringify(after);
    expect(text).not.toContain("blob:");
    expect(text).not.toMatch(/scale|outer|inner|selection|frozen/);
  });

  test("US-039-AC7: a capture that fails shows the SHOT-CAPTURE message, draws no overlay, hides nothing and sends nothing", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: { error: "SHOT-CAPTURE: permission denied" } } });
    openSunnah();
    await waitSunnah("ready");
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    const callsBefore = mem.platformCalls().length;
    fireEvent.click(sendButton());
    await waitFor(() => expect(shotMessage()).toBe(CAPTURE_FAILED));
    expect(overlay()).toBeNull();
    expect(mem.platformCalls().slice(callsBefore)).toEqual(["captureWindow"]);
    expect(mem.sunnahSurface()!.visible).toBe(true);
    expect(mem.snapshot()).toEqual(before);
    expect(mem.logLines()).toEqual([`${T0} SHOT-CAPTURE`]);
  });

  test("US-039-AC7: the same message when the bridge rejects with something else (any capture failure)", async () => {
    await renderSunnahShell({ override: () => ({ captureWindow: () => Promise.reject("xcap: no window") }) });
    await openReadySunnah();
    await shellListening();
    fireEvent.click(sendButton());
    await waitFor(() => expect(shotMessage()).toBe(CAPTURE_FAILED));
    expect(overlay()).toBeNull();
  });

  test("US-039-AC1: a second start while one runs is ignored (one capture, one overlay)", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    await startShot();
    fireEvent.click(sendButton());
    await act(async () => undefined);
    expect(mem.platformCalls().filter((c) => c === "captureWindow")).toHaveLength(1);
    expect(document.querySelectorAll("[data-shot-overlay]")).toHaveLength(1);
  });
});

describe("US-028-AC7 Send to screen in the Sunnah view", () => {
  test("US-028-AC7: Send to screen in the Sunnah view starts the screenshot selection; nothing is sent until an area is confirmed", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    await waitFor(() => expect(mem.snapshot()).toHaveProperty("idleScreen"));
    const before = mem.snapshot();
    const send = document.querySelector('[data-view="sunnah"] [data-send-to-screen] button') as HTMLButtonElement;
    expect(send.textContent).toBe("Send to screen");
    fireEvent.click(send);
    await waitFor(() => expect(overlay()).not.toBeNull());
    expect(mem.platformCalls()).toContain("captureWindow");
    expect(mem.snapshot()).toEqual(before);
    drag([300, 250], [940, 510]);
    expect(mem.snapshot()).toEqual(before);
    await act(async () => void fireEvent.click(action("present")));
    await waitFor(() => expect(mem.snapshot()).toMatchObject({ audience: "live", live: { kind: "image" } }));
  });

  test("US-028-AC7: the rail Present button in the Sunnah view does the same (it presses the view's Send to screen)", async () => {
    const { mem } = await renderSunnahShell({ memory: { capture: CAPTURE } });
    openSunnah();
    await waitSunnah("ready");
    await waitFor(() => expect(railButton("present").disabled).toBe(false));
    const before = mem.snapshot();
    const listening = keydownListeners();
    fireEvent.click(railButton("present"));
    await waitFor(() => expect(overlay()).not.toBeNull());
    expect(mem.snapshot()).toEqual(before);
    await waitFor(() => expect(keydownListeners()).toBeGreaterThan(listening));
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    await waitFor(() => expect(overlay()).toBeNull());
    expect(mem.snapshot()).toEqual(before);
  });
});

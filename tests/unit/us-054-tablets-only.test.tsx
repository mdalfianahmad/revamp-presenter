// @vitest-environment jsdom
// Session 28: US-054 presenting to tablets when no audience window can exist (one monitor and the
// big-window option off), on the shipped host shell. Whether tablets are running is given to the
// Send gate by the host (from the remote status); the presenting reducer never reads the bridge.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShellApp } from "../../src/app/shell/ShellApp";
import { AUDIENCE_REFERENCE } from "../../src/presenting/limits";
import { PRESENTING_STRINGS } from "../../src/presenting/strings";
import { setMeasurerFactory } from "../../src/quran/measure";
import { createMemoryBridge } from "../../src/platform/memory";
import { setSecondDisplay } from "../../src/presenting/screen";
import type { Size } from "../../src/quran/layout";
import { presentingReducer, INITIAL_PRESENTING } from "../../src/presenting/reducer";
import { configText, FIXED_CLOCK } from "./helpers/render-shell";
import { LAPTOP, PROJECTOR, report } from "./helpers/displays";
import { openAndSend, published, sendError, settle, status } from "./helpers/displays-shell";
import { openTabletsCard, renderTabletsShell, toggle } from "./helpers/tablets-shell";
import { fakeMeasurer } from "./helpers/fake-measurer";
import { bundledFiles } from "./helpers/quran-data";
import { enterQuran, liveQuran, openQuranFromRail } from "./helpers/quran-shell";

const DISPLAY_NONE = "No screen to send to. Connect a display or turn on the big-window option. Code DISPLAY-NONE.";
const ONE_SCREEN = report([LAPTOP]);
const tabletsOn = (c: { remote: { enabled: boolean }; display: { fallbackWindow: boolean } }) => {
  c.display.fallbackWindow = false;
  c.remote.enabled = true;
};
const noWindowTabletsOff = (c: { display: { fallbackWindow: boolean } }) => {
  c.display.fallbackWindow = false;
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setMeasurerFactory(null);
  setSecondDisplay(true);
});

describe("US-054-AC1: with tablet displays running and no audience window possible, Send makes the content live, with or without a tablet", () => {
  test("US-054-AC1: no tablet connected: Send goes live, no error, and no audience window is made", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: tabletsOn });
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    expect((await mem.host.remoteStatus()).clients).toBe(0);
    await openAndSend();
    expect(sendError()).toBeNull();
    expect(published(mem).audience).toBe("live");
    expect(published(mem).live?.kind).toBe("slides");
    expect(mem.audienceWindows()).toEqual([]);
  });

  test("US-054-AC1: two tablets connected: Send goes live the same way", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: tabletsOn });
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    mem.setRemoteClients(2);
    await settle();
    await openAndSend();
    expect(sendError()).toBeNull();
    expect(published(mem).audience).toBe("live");
  });

  test("US-054-AC1: the reducer is given the gate as an input: the same send action is refused or accepted only by what it is given", () => {
    const content = { kind: "image", title: "x", payload: { png: "data:image/png;base64,AAAA" } };
    expect(presentingReducer(INITIAL_PRESENTING, { type: "send", content, screenAvailable: false })).toBe(INITIAL_PRESENTING);
    expect(presentingReducer(INITIAL_PRESENTING, { type: "send", content, screenAvailable: true }).audience).toBe("live");
  });
});

describe("US-054-AC2: in that situation the status text reads Tablets only where it would read No display", () => {
  test("US-054-AC2: idle, live and black all read Tablets only while tablets run with no audience window", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: tabletsOn });
    await waitFor(() => expect(status()).toBe("Tablets only"));
    expect(PRESENTING_STRINGS.status.tabletsOnly).toBe("Tablets only");
    await openAndSend();
    expect(status()).toBe("Tablets only");
    fireEvent.click(screen.getAllByRole("button", { name: PRESENTING_STRINGS.bar.black })[0]);
    await settle();
    expect(published(mem).audience).toBe("black");
    expect(status()).toBe("Tablets only");
  });

  test("US-054-AC2: with a second display the status is unchanged (Display ready) even with tablets running", async () => {
    const { mem } = await renderTabletsShell({ monitors: report([LAPTOP, PROJECTOR]), edit: tabletsOn });
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    await settle();
    expect(status()).toBe("Display ready");
  });

  test("US-054-AC2: turning tablet displays off in Settings puts the status back to No display", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: tabletsOn });
    await waitFor(() => expect(status()).toBe("Tablets only"));
    await openTabletsCard();
    await toggle();
    await waitFor(() => expect(mem.remoteRunning()).toBe(false));
    await waitFor(() => expect(status()).toBe("No display"));
  });
});

describe("US-054-AC3: with tablet displays off, US-028-AC8 is unchanged", () => {
  test("US-054-AC3: tablets off, one monitor, big-window option off: DISPLAY-NONE message, state stays idle, status No display", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: noWindowTabletsOff });
    await settle();
    expect(status()).toBe("No display");
    await openAndSend();
    expect(sendError()).toBe(DISPLAY_NONE);
    expect(published(mem)?.audience ?? "idle").toBe("idle");
    expect(applies(mem)).toBe(0);
  });

  test("US-054-AC3: tablets switched on but not running (port used by another program): still DISPLAY-NONE and idle", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: tabletsOn, remote: { busyPorts: [8317] } });
    await settle();
    expect(mem.remoteRunning()).toBe(false);
    expect(status()).toBe("No display");
    await openAndSend();
    expect(sendError()).toBe(DISPLAY_NONE);
    expect(published(mem)?.audience ?? "idle").toBe("idle");
  });

  test("US-054-AC3: tablets turned off after being on: Send is refused again with DISPLAY-NONE", async () => {
    const { mem } = await renderTabletsShell({ monitors: ONE_SCREEN, edit: tabletsOn });
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    await openTabletsCard();
    await toggle();
    await waitFor(() => expect(status()).toBe("No display"));
    fireEvent.click(document.querySelector('[data-rail="home"]')!);
    await openAndSend();
    expect(sendError()).toBe(DISPLAY_NONE);
    expect(published(mem)?.audience ?? "idle").toBe("idle");
  });
});

const applies = (mem: { mutations: readonly string[] }) => mem.mutations.filter((m) => m === "remoteApply").length;

describe("US-054-AC4: with no audience window, Quran paging uses the reference size", () => {
  test("US-054-AC4: tablets only: the host paginates the live surah at the audience reference size", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const sizes: Size[] = [];
    setMeasurerFactory(() => async (size) => {
      sizes.push({ ...size });
      return fakeMeasurer(1600);
    });
    const mem = createMemoryBridge(null, { files: { "config.json": configText(tabletsOn) }, bundled: bundledFiles(), monitors: ONE_SCREEN });
    const published: unknown[] = [];
    await mem.audience.onPresenting((s) => published.push(s));
    render(<ShellApp bridge={mem.host} clock={FIXED_CLOCK} />);
    await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    await settle();
    expect(await mem.host.audienceViewport()).toBeNull();
    await openQuranFromRail();
    enterQuran("67");
    fireEvent.click(screen.getByRole("button", { name: PRESENTING_STRINGS.send }));
    await waitFor(() => expect(liveQuran(published)).not.toBeNull());
    await waitFor(() => expect(sizes.length).toBeGreaterThan(0));
    // Every pagination of the live payload was at the reference size (the Quran view's own host
    // list does not paginate; the measurer is only used for the audience pages).
    expect(sizes.every((s) => s.width === AUDIENCE_REFERENCE.width && s.height === AUDIENCE_REFERENCE.height)).toBe(true);
  });
});

// @vitest-environment jsdom
// Session 4 criteria observed in the SHIPPED host shell (`ShellApp`, as the host page mounts it),
// on the in-memory bridge. Nothing here mounts the displays runtime by hand: if the shell does not
// poll, place and fall back by itself, these tests fail.
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AudienceApp } from "../../src/audience/main";
import { userMessage } from "../../src/log/errors";
import { setSecondDisplay } from "../../src/presenting/screen";
import { LAPTOP, PROJECTOR, TV, report } from "./helpers/displays";
import { advance, next, openAndSend, pollers, published, renderShippedShell, sendError, settle, slideIndex, status } from "./helpers/displays-shell";
import { resetFixtures } from "./helpers/presenting-shell";

const FALLBACK_SPEC = { kind: "fallback", title: "Revamp Presenter: Audience", width: 1280, height: 720, resizable: true, decorations: true };
const fullscreenOn = (m: typeof PROJECTOR) => ({
  kind: "fullscreen",
  monitor: { x: m.x, y: m.y, width: m.width, height: m.height, scale: m.scale },
  decorations: false,
});

afterEach(() => {
  vi.useRealTimers();
  resetFixtures();
  setSecondDisplay(true);
});

describe("the shipped host shell runs the displays runtime", () => {
  test("US-036-AC1: the shipped shell reads the monitor list on start and every 2 seconds, and a change re-runs placement", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]) });
    expect(r.mem.audienceWindows()).toMatchObject([fullscreenOn(PROJECTOR)]);
    const reads = r.mem.monitorReads();
    expect(reads).toBeGreaterThan(0);
    expect(pollers()).toBe(1);
    await advance(1999);
    expect(r.mem.monitorReads()).toBe(reads);
    await advance(1);
    expect(r.mem.monitorReads()).toBe(reads + 1);
    const applies = r.mem.audienceApplied().length;
    await advance(2000); // unchanged list: placement not re-applied
    expect(r.mem.audienceApplied().length).toBe(applies);
    r.mem.setMonitors(report([LAPTOP]));
    await advance(2000);
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    expect(r.mem.audienceApplied().length).toBe(applies + 1);
  });

  test("US-034-AC2: the shipped shell puts the audience window fullscreen on the monitor not holding the host window; with three, the first neither primary nor host", async () => {
    const two = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR], 1) });
    expect(two.mem.audienceWindows()).toMatchObject([fullscreenOn(LAPTOP)]);
    two.unmount();
    vi.useRealTimers();
    const three = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR, TV], 0) });
    expect(three.mem.audienceWindows()).toMatchObject([fullscreenOn(PROJECTOR)]);
  });

  test("US-035-AC1: with one monitor and the option on, the shipped shell opens one normal resizable window titled Revamp Presenter: Audience, 1280x720", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]) });
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    expect(status()).toBe("Display ready");
  });
});

describe("US-036-AC2 and US-035-AC2 in the shipped shell: presenting state, status and Send follow the placement", () => {
  test("US-036-AC2: when the audience monitor goes away while live, presenting state is unchanged and the window is the fallback one", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]) });
    await openAndSend();
    await next();
    expect(published(r.mem).audience).toBe("live");
    expect(slideIndex(r.mem)).toBe(1);
    expect(status()).toBe("Live");
    const before = published(r.mem);
    const publishes = r.mem.mutations.filter((m) => m === "publishPresenting").length;
    r.mem.setMonitors(report([LAPTOP]));
    await advance(2000);
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    expect(published(r.mem)).toEqual(before);
    expect(r.mem.mutations.filter((m) => m === "publishPresenting").length).toBe(publishes);
    expect(status()).toBe("Live");
  });

  test("US-036-AC2: with no fallback option the status reads No display, presenting state is still unchanged, and the window is gone", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]), edit: (c) => (c.display.fallbackWindow = false) });
    await openAndSend();
    expect(status()).toBe("Live");
    const before = published(r.mem);
    r.mem.setMonitors(report([LAPTOP]));
    await advance(2000);
    expect(status()).toBe("No display");
    expect(published(r.mem)).toEqual(before);
    expect(published(r.mem).audience).toBe("live");
    expect(r.mem.audienceWindows()).toEqual([]);
  });

  test("US-035-AC2: one monitor and the option off: no window, the status reads No display, and Send is refused with the no-display message", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]), edit: (c) => (c.display.fallbackWindow = false) });
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(status()).toBe("No display");
    const before = published(r.mem);
    await openAndSend();
    expect(sendError()).toBe(userMessage("DISPLAY-NONE"));
    expect(published(r.mem)).toEqual(before);
    expect(published(r.mem).audience).toBe("idle");
    expect(status()).toBe("No display");
  });

  test("US-035-AC2: turning the option on in config makes Send work and opens the fallback window, with no restart", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]), edit: (c) => (c.display.fallbackWindow = false) });
    await r.store().update((c) => (c.display.fallbackWindow = true));
    await settle();
    expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]);
    expect(status()).toBe("Display ready");
    await openAndSend();
    expect(sendError()).toBeNull();
    expect(published(r.mem).audience).toBe("live");
  });
});

describe("US-035-AC3 in the shipped shell: closing the fallback window while live acts as Stop", () => {
  test("US-035-AC3: the person closes the fallback window while live: presenting goes idle and the audience is told", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]) });
    await openAndSend();
    expect(published(r.mem).audience).toBe("live");
    expect(r.mem.closeAudienceByUser()).toBe(true);
    await settle();
    expect(published(r.mem).audience).toBe("idle");
    expect(published(r.mem).live).toBeNull();
    expect(status()).toBe("Display ready");
  });

  test("US-035-AC3: the app closing the window because a display changed does not stop presenting", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]), edit: (c) => (c.display.fallbackWindow = false) });
    await openAndSend();
    r.mem.setMonitors(report([LAPTOP]));
    await advance(2000);
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(published(r.mem).audience).toBe("live");
  });

  test("US-035-AC3: after the person closed the fallback window, the next Send opens it again", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]) });
    await openAndSend();
    r.mem.closeAudienceByUser();
    await settle();
    expect(r.mem.audienceWindows()).toEqual([]);
    await openAndSend();
    await waitFor(() => expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]));
    expect(published(r.mem).audience).toBe("live");
  });

  test("US-035-AC3: closing the fullscreen window while live does not stop presenting; the next poll puts it back", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]) });
    await openAndSend();
    r.mem.closeAudienceByUser();
    await settle();
    expect(published(r.mem).audience).toBe("live");
    await advance(2000);
    expect(r.mem.audienceWindows()).toMatchObject([fullscreenOn(PROJECTOR)]);
  });
});

describe("US-036-AC3 in the shipped shell: a monitor appears while live", () => {
  test("US-036-AC3: the window moves to the new monitor fullscreen, and the audience page shows the same content at the same page", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]) });
    await openAndSend();
    await next();
    await next();
    expect(slideIndex(r.mem)).toBe(2);
    const before = published(r.mem);
    r.mem.setMonitors(report([LAPTOP, PROJECTOR]));
    await advance(2000);
    expect(r.mem.audienceWindows()).toMatchObject([fullscreenOn(PROJECTOR)]);
    expect(published(r.mem)).toEqual(before);
    expect(status()).toBe("Live");
    // The audience page of the moved (or re-created) window loads the channel's state.
    const { container } = render(<AudienceApp bridge={r.mem.audience} />);
    await waitFor(() => expect(container.querySelector("img.audience-media")).not.toBeNull());
    expect(container.querySelector("img.audience-media")?.getAttribute("src")).toBe("https://fixture.test/s3.png");
  });
});

describe("the shipped shell under React StrictMode (effects run twice) and on unmount", () => {
  test("US-036-AC4: a double mount ends with one audience window, one poller and no overlapping window changes", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]), strict: true, audienceApplyDelayMs: 2 });
    r.mem.setMonitors(report([LAPTOP]));
    await advance(2000);
    await waitFor(() => expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC]));
    expect(pollers()).toBe(1);
    expect(r.mem.audienceMaxOverlap()).toBe(1);
  });

  test("US-036-AC4: 20 plug and unplug changes 500 ms apart in the shipped shell end with one audience window and the right placement", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP]), audienceApplyDelayMs: 1 });
    for (let i = 0; i < 20; i++) {
      r.mem.setMonitors(report(i % 2 === 0 ? [LAPTOP, PROJECTOR] : [LAPTOP]));
      await advance(500);
      expect(r.mem.audienceWindows().length).toBeLessThanOrEqual(1);
    }
    await advance(2000);
    await waitFor(() => expect(r.mem.audienceWindows()).toEqual([FALLBACK_SPEC])); // 20th change: unplugged
    expect(r.mem.audienceMaxOverlap()).toBe(1);
  });

  test("US-036-AC1: when the host page goes away the polling stops", async () => {
    const r = await renderShippedShell({ monitors: report([LAPTOP, PROJECTOR]) });
    expect(pollers()).toBe(1);
    r.unmount();
    expect(pollers()).toBe(0);
  });
});

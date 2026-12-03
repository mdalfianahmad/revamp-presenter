// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { AudienceApp } from "../../src/audience/main";
import { userMessage } from "../../src/log/errors";
import { lastSendMessage, renderDisplays, settle } from "./helpers/displays-shell";
import { LAPTOP, PROJECTOR, report } from "./helpers/displays";

const status = () => document.querySelector("[data-status]")?.textContent;
const audienceState = () => document.querySelector("[data-test-audience]")?.textContent;
const slide = () => document.querySelector("[data-test-slide]")?.textContent;
const send = async () => {
  fireEvent.click(screen.getByRole("button", { name: "test send" }));
  await settle();
};

describe("US-036-AC2 and US-035-AC2 in the host: presenting state, status and Send follow the placement", () => {
  test("US-036-AC2: when the audience monitor goes away while live, presenting state is unchanged and the window is the fallback one", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP, PROJECTOR]) });
    await send();
    fireEvent.click(screen.getByRole("button", { name: "test next" }));
    await settle();
    expect(audienceState()).toBe("live");
    expect(slide()).toBe("1");
    const published = r.mem.snapshot();
    const publishes = r.mem.mutations.filter((m) => m === "publishPresenting").length;
    r.mem.setMonitors(report([LAPTOP]));
    r.clock.advance(2000);
    await settle();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fallback"]);
    expect(audienceState()).toBe("live");
    expect(slide()).toBe("1");
    expect(r.mem.snapshot()).toEqual(published);
    expect(r.mem.mutations.filter((m) => m === "publishPresenting").length).toBe(publishes);
    expect(status()).toBe("Live");
  });

  test("US-036-AC2: with no fallback option the status reads No display, presenting state is still unchanged, and the window is gone", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP, PROJECTOR]), edit: (c) => (c.display.fallbackWindow = false) });
    await send();
    expect(status()).toBe("Live");
    const published = r.mem.snapshot();
    r.mem.setMonitors(report([LAPTOP]));
    r.clock.advance(2000);
    await settle();
    expect(status()).toBe("No display");
    expect(audienceState()).toBe("live");
    expect(r.mem.snapshot()).toEqual(published);
    expect(r.mem.audienceWindows()).toEqual([]);
  });

  test("US-035-AC2: one monitor and the option off: Send is refused with the no-display message and nothing goes live", async () => {
    await renderDisplays({ monitors: report([LAPTOP]), edit: (c) => (c.display.fallbackWindow = false) });
    expect(status()).toBe("No display");
    await send();
    expect(lastSendMessage()).toBe(userMessage("DISPLAY-NONE"));
    expect(audienceState()).toBe("idle");
  });

  test("US-035-AC2: turning the option on in config makes Send work and opens the fallback window", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP]), edit: (c) => (c.display.fallbackWindow = false) });
    await r.store.update((c) => (c.display.fallbackWindow = true));
    await settle();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fallback"]);
    expect(status()).toBe("Display ready");
    await send();
    expect(lastSendMessage()).toBeNull();
    expect(audienceState()).toBe("live");
  });
});

describe("US-035-AC3 in the host: closing the fallback window while live acts as Stop", () => {
  test("US-035-AC3: the person closes the fallback window while live: presenting goes idle and the audience is told", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP]) });
    await send();
    expect(audienceState()).toBe("live");
    r.mem.closeAudienceByUser();
    await settle();
    expect(audienceState()).toBe("idle");
    expect((r.mem.snapshot() as { audience: string }).audience).toBe("idle");
    expect((r.mem.snapshot() as { live: unknown }).live).toBeNull();
  });

  test("US-035-AC3: the app closing the window because a display changed does not stop presenting", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP, PROJECTOR]), edit: (c) => (c.display.fallbackWindow = false) });
    await send();
    r.mem.setMonitors(report([LAPTOP]));
    r.clock.advance(2000);
    await settle();
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(audienceState()).toBe("live");
  });

  test("US-035-AC3: after the person closed the fallback window, the next Send opens it again", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP]) });
    await send();
    r.mem.closeAudienceByUser();
    await settle();
    expect(r.mem.audienceWindows()).toEqual([]);
    await send();
    await waitFor(() => expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fallback"]));
    expect(audienceState()).toBe("live");
  });

  test("US-035-AC3: closing the fullscreen window while live does not stop presenting", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP, PROJECTOR]) });
    await send();
    r.mem.closeAudienceByUser();
    await settle();
    expect(audienceState()).toBe("live");
    r.clock.advance(2000);
    await settle();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fullscreen"]);
  });
});

describe("US-036-AC3 in the host: a monitor appears while live", () => {
  test("US-036-AC3: the audience page created for the new window shows the same content at the same page", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP]) });
    await send();
    fireEvent.click(screen.getByRole("button", { name: "test next" }));
    fireEvent.click(screen.getByRole("button", { name: "test next" }));
    await settle();
    expect(slide()).toBe("2");
    r.mem.setMonitors(report([LAPTOP, PROJECTOR]));
    r.clock.advance(2000);
    await settle();
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fullscreen"]);
    expect(status()).toBe("Live");
    // The audience page of the moved (or re-created) window loads the channel's state.
    const { container } = (await import("@testing-library/react")).render(<AudienceApp bridge={r.mem.audience} />);
    await waitFor(() => expect(container.querySelector("img.audience-media")).not.toBeNull());
    expect(container.querySelector("img.audience-media")?.getAttribute("src")).toBe("https://fixture.test/s3.png");
  });
});

describe("the runtime under React StrictMode (effects run twice) and on unmount", () => {
  test("US-036-AC4: a double mount ends with one audience window, one poller and no overlapping window changes", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP, PROJECTOR]), strict: true, audienceApplyDelayMs: 2 });
    r.mem.setMonitors(report([LAPTOP]));
    r.clock.advance(2000);
    await settle();
    await settle();
    expect(r.clock.intervals()).toEqual([2000]);
    expect(r.mem.audienceWindows().map((w) => w.kind)).toEqual(["fallback"]);
    expect(r.mem.audienceMaxOverlap()).toBe(1);
  });

  test("US-036-AC1: when the host page goes away the polling stops", async () => {
    const r = await renderDisplays({ monitors: report([LAPTOP, PROJECTOR]) });
    expect(r.clock.intervals()).toEqual([2000]);
    r.unmount();
    expect(r.clock.intervals()).toEqual([]);
  });
});

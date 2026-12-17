// @vitest-environment jsdom
// S32-retry (owner report, 17 December 2026: slides on the tablet showed "could not be loaded",
// then appeared only after the same slides were sent again). A slide image that fails on the
// tablet is asked for again every `REMOTE_PAGE.slideRetryMs` while its placeholder shows, and
// replaces the placeholder once it loads, with no new event. The audience window does not retry.
import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { TabletApp } from "../../src/remote/TabletApp";
import { REMOTE_PAGE } from "../../src/remote/limits";
import { AudienceRenderer } from "../../src/audience/render/AudienceRenderer";
import { FakeSource } from "./helpers/tablet-fakes";
import { A, ev, makeTablet, slides } from "./helpers/tablet-env";

async function mount(t: ReturnType<typeof makeTablet>) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(<TabletApp bridge={t.bridge} env={t.env} />);
  });
  return result;
}
const shown = (c: HTMLElement) => c.querySelector<HTMLImageElement>("[data-remote-stage] img.audience-media");
const retries = (c: HTMLElement) => c.querySelectorAll<HTMLImageElement>("[data-slide-retry]");
const placeholder = (c: HTMLElement) => c.querySelector("[data-slide-failed]");

describe("S32-retry: a failed slide image on the tablet is asked for again", () => {
  test("S32-retry: the placeholder stays while the image is retried every slideRetryMs, and the image replaces it once it loads, with no new event", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    act(() => FakeSource.last.open());
    act(() => FakeSource.last.send(ev(slides(2))));
    const first = shown(container)!;
    expect(first.getAttribute("src")).toBe(A(3));

    act(() => void fireEvent.error(first));
    expect(placeholder(container)).not.toBeNull();
    expect(retries(container)).toHaveLength(0);

    // Not before the retry time.
    act(() => t.timers.advance(REMOTE_PAGE.slideRetryMs - 1));
    expect(retries(container)).toHaveLength(0);
    act(() => t.timers.advance(1));
    const second = retries(container);
    expect(second).toHaveLength(1);
    expect(second[0].getAttribute("src")).toBe(A(3));
    expect(second[0].hidden).toBe(true);
    expect(placeholder(container)).not.toBeNull();

    // A retry still loading is not replaced by the next one (the laptop may hold it up to 20 s).
    act(() => t.timers.advance(REMOTE_PAGE.slideRetryMs * 5));
    expect(retries(container)).toHaveLength(1);
    expect(retries(container)[0]).toBe(second[0]);

    // It fails too: the next try comes one retry time later.
    act(() => void fireEvent.error(second[0]));
    expect(retries(container)).toHaveLength(0);
    expect(placeholder(container)).not.toBeNull();
    act(() => t.timers.advance(REMOTE_PAGE.slideRetryMs));
    const third = retries(container);
    expect(third).toHaveLength(1);

    // It loads: the slide is shown, the placeholder is gone, nothing more is scheduled for it.
    act(() => void fireEvent.load(third[0]));
    expect(placeholder(container)).toBeNull();
    expect(retries(container)).toHaveLength(0);
    expect(shown(container)?.getAttribute("src")).toBe(A(3));
    act(() => t.timers.advance(REMOTE_PAGE.slideRetryMs * 3));
    expect(retries(container)).toHaveLength(0);
    expect(FakeSource.all).toHaveLength(1);
  });

  test("S32-retry: turning to another slide stops the retries of the one that failed", async () => {
    const t = makeTablet();
    const { container } = await mount(t);
    act(() => FakeSource.last.open());
    act(() => FakeSource.last.send(ev(slides(0))));
    act(() => void fireEvent.error(shown(container)!));
    act(() => FakeSource.last.send(ev(slides(1))));
    expect(placeholder(container)).toBeNull();
    expect(shown(container)?.getAttribute("src")).toBe(A(2));
    act(() => t.timers.advance(REMOTE_PAGE.slideRetryMs * 3));
    expect(retries(container)).toHaveLength(0);
  });

  test("S32-retry: the retry time is the tablet's 2-second retry", () => {
    expect(REMOTE_PAGE.slideRetryMs).toBe(REMOTE_PAGE.retryMs);
  });

  test("S32-retry: the audience window's renderer (no retry given) never asks again", () => {
    vi.useFakeTimers();
    try {
      const live = { kind: "slides", title: "S", payload: { images: ["data:image/png;base64,AAAA"], index: 0 } };
      const { container } = render(<AudienceRenderer view={{ audience: "live", live, keyboard: "on", idleScreen: "revamp" } as never} width={1280} height={720} />);
      const img = container.querySelector<HTMLImageElement>("img.audience-media")!;
      act(() => void fireEvent.error(img));
      act(() => void vi.advanceTimersByTime(60_000));
      expect(placeholder(container)).not.toBeNull();
      expect(retries(container)).toHaveLength(0);
      expect(container.querySelectorAll("img")).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

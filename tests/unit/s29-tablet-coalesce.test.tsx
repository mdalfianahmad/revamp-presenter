// @vitest-environment jsdom
// S29-freeze (owner report, 13 December 2026: the tablet froze, then caught up with the audience
// screen by showing what it had missed). The page draws only the newest of the states that arrived
// since it last drew, and never an older one after a newer one. Fake stream, fake timers, and a
// deferred draw the test runs by hand (`manualDefer`).
import { describe, expect, test } from "vitest";
import { act, render } from "@testing-library/react";
import { TabletApp } from "../../src/remote/TabletApp";
import { FakeSource } from "./helpers/tablet-fakes";
import { A, ev, makeTablet, pdf } from "./helpers/tablet-env";

/** The page shown now: the PDF page image's path, or null. */
const shownImage = (c: HTMLElement) => c.querySelector<HTMLImageElement>("[data-remote-stage] img")?.getAttribute("src") ?? null;

async function mounted(t: ReturnType<typeof makeTablet>) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(<TabletApp bridge={t.bridge} env={t.env} />);
  });
  act(() => FakeSource.last.open());
  return result.container;
}

describe("S29-freeze: the tablet draws only the newest pending state", () => {
  test("S29-freeze: a burst of 20 states that arrives before the page draws shows only the last, and none of the 19 before it is ever drawn", async () => {
    const t = makeTablet(undefined, { manualDefer: true });
    const container = await mounted(t);
    act(() => {
      for (let page = 1; page <= 20; page++) FakeSource.last.send(ev(pdf(page, 20)));
    });
    // Nothing is drawn until the page's deferred draw runs, and one draw is queued, not twenty.
    expect(shownImage(container)).toBeNull();
    expect(t.deferred).toHaveLength(1);
    act(() => t.runDeferred());
    expect(shownImage(container)).toBe(A(100 + 19));
    // Every drawn page fetches the pages next to it (US-052-AC8): only page 20's neighbour was
    // fetched, so none of pages 1 to 19 was ever drawn.
    expect(t.loaded).toEqual([A(100 + 18)]);
  });

  test("S29-freeze: bursts and single states in any mix never show an older state after a newer one, and always end on the newest", async () => {
    const t = makeTablet(undefined, { manualDefer: true });
    const container = await mounted(t);
    // Pages in publish order; the page draws at the marked points (|).
    const plan: (number | "|")[] = [1, "|", 2, 3, 4, "|", 5, "|", 6, 7, "|", "|", 8, 9, 10, 11, 12, "|"];
    const shown: number[] = [];
    for (const step of plan) {
      if (step === "|") {
        act(() => t.runDeferred());
        const src = shownImage(container);
        const page = src === null ? null : Number.parseInt(src.slice("/asset/".length), 16) - 99;
        if (page !== null && shown[shown.length - 1] !== page) shown.push(page);
      } else act(() => FakeSource.last.send(ev(pdf(step, 20))));
    }
    expect(shown).toEqual([1, 4, 5, 7, 12]);
    expect(shown.every((p, i) => i === 0 || p > shown[i - 1])).toBe(true);
    expect(shownImage(container)).toBe(A(100 + 11));
  });

  test("S29-freeze: a state that arrives on its own is drawn at the next draw, with nothing held back", async () => {
    const t = makeTablet(undefined, { manualDefer: true });
    const container = await mounted(t);
    act(() => FakeSource.last.send(ev(pdf(3, 20))));
    expect(t.deferred).toHaveLength(1);
    act(() => t.runDeferred());
    expect(shownImage(container)).toBe(A(102));
    // No draw is left queued once it ran: the next state queues one again.
    expect(t.deferred).toHaveLength(0);
    act(() => FakeSource.last.send(ev(pdf(4, 20))));
    expect(t.deferred).toHaveLength(1);
    act(() => t.runDeferred());
    expect(shownImage(container)).toBe(A(103));
  });
});

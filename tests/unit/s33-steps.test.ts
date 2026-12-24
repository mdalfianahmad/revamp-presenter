// S33-lag (owner report, 24 December 2026: five tablets and a 438-page PDF): what did not change
// since the last publish is not sent again, between the windows and to the tablets.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createPublisher, createReceiver, fillKept, stepFrom } from "../../src/platform/step";
import { createRemoteBridge, type RemoteEvent } from "../../src/platform/remote";
import { presentingReducer, INITIAL_PRESENTING } from "../../src/presenting/reducer";
import { FakeSource, ManualTimers } from "./helpers/tablet-fakes";

const pages = Array.from({ length: 438 }, (_, i) => `data:image/jpeg;base64,${String(i).repeat(1000)}`);
const pdf = { kind: "pdf", title: "P", payload: { slot: "remind", pageCount: 438, page: 1, pages } };
const sent = presentingReducer(INITIAL_PRESENTING, { type: "send", content: pdf, screenAvailable: true });
const turned = presentingReducer(sent, { type: "page", delta: 1 });

describe("S33 steps", () => {
  test("S33: a page turn of a 438-page PDF is a step without the pages; filled in it is the same state", () => {
    const step = stepFrom(sent, turned)!;
    expect(step.kept).toEqual(["pages"]);
    expect(JSON.stringify(step).length).toBeLessThan(300);
    expect(fillKept(sent, step)).toEqual(turned);
  });

  test("S33: black, and black off, are steps too; a new Send, Stop and small content are whole", () => {
    const black = presentingReducer(turned, { type: "black" });
    expect(stepFrom(turned, black)!.kept).toEqual(["pages"]);
    expect(stepFrom(turned, presentingReducer(turned, { type: "send", content: pdf, screenAvailable: true }))).toBeNull();
    expect(stepFrom(turned, presentingReducer(turned, { type: "stop" }))).toBeNull();
    expect(stepFrom(null, turned)).toBeNull();
  });

  test("S33: a step that cannot be filled (another kind, nothing before it) gives nothing", () => {
    const step = stepFrom(sent, turned)!;
    expect(fillKept(null, step)).toBeNull();
    expect(fillKept({ audience: "live", live: { kind: "image", payload: { pages } } }, step)).toBeNull();
    expect(fillKept({ audience: "live", live: { kind: "pdf", payload: {} } }, step)).toBeNull();
  });

  test("S33: the host sends the whole state first, then steps, and the whole state again after a refusal", async () => {
    const calls: { state: unknown; kept?: string[] }[] = [];
    let refuse = false;
    const publish = createPublisher(async (args) => {
      calls.push(args);
      if (refuse && args.kept) throw new Error("PRESENTING-BASE");
    });
    await publish(sent);
    await publish(turned);
    expect(calls.map((c) => c.kept)).toEqual([undefined, ["pages"]]);
    refuse = true;
    const next = presentingReducer(turned, { type: "page", delta: 1 });
    await publish(next);
    expect(calls).toHaveLength(4);
    expect(calls[3]).toEqual({ state: next });
  });

  test("S33: a step never overtakes the whole state still on its way", async () => {
    const calls: (string[] | undefined)[] = [];
    let finish = () => {};
    const publish = createPublisher((args) => {
      calls.push(args.kept);
      return args.kept ? Promise.resolve() : new Promise<void>((r) => (finish = r));
    });
    const first = publish(sent);
    const second = publish(turned);
    await Promise.resolve();
    expect(calls).toEqual([undefined]);
    finish();
    await Promise.all([first, second]);
    expect(calls).toEqual([undefined, ["pages"]]);
  });

  test("S33: the audience window fills a step from what it holds, and asks once for the state when it holds nothing", async () => {
    const step = stepFrom(sent, turned)!;
    const seen: unknown[] = [];
    const ask = vi.fn(async () => turned);
    const a = createReceiver(ask);
    a.receive(sent, (s) => seen.push(s));
    a.receive(step, (s) => seen.push(s));
    expect(seen).toEqual([sent, turned]);
    expect(ask).not.toHaveBeenCalled();
    // A page reloaded while live: a step arrives before anything whole.
    const b = createReceiver(ask);
    const late: unknown[] = [];
    b.receive(step, (s) => late.push(s));
    await vi.waitFor(() => expect(late).toEqual([turned]));
    b.receive(stepFrom(sent, presentingReducer(turned, { type: "page", delta: 1 }))!, (s) => late.push(s));
    expect(late).toHaveLength(2);
    expect(ask).toHaveBeenCalledTimes(1);
    // The state it asked for on load is a base as well.
    const c = createReceiver(ask);
    expect(await c.request()).toBe(turned);
    const after: unknown[] = [];
    c.receive(step, (s) => after.push(s));
    expect(after).toEqual([turned]);
  });
});

describe("S33 tablet stream", () => {
  beforeEach(() => FakeSource.reset());
  const text = { audience: "live", live: { kind: "text", title: "T", payload: { html: "<p>بِسْمِ</p>", zoom: 160, scroll: 0 } }, keyboard: "on", idleScreen: "none" };
  const step = (scroll: number) => ({ view: { ...text, live: { ...text.live, payload: { zoom: 160, scroll } } }, stage: null, build: "b", kept: ["html"] });

  test("S33: a stream step is filled from the event before it, for every listener", async () => {
    const bridge = createRemoteBridge({ streamPath: "/stream", retryMs: 2000, openStream: (p) => new FakeSource(p), timers: new ManualTimers() });
    const events: RemoteEvent[] = [];
    await bridge.onRemote((e) => events.push(e));
    bridge.connect();
    FakeSource.last.open();
    FakeSource.last.send({ view: text, stage: null, build: "b" });
    FakeSource.last.send(step(0.1));
    FakeSource.last.send(step(0.2));
    expect(events.map((e) => e.view)).toEqual([0, 0.1, 0.2].map((scroll) => ({ ...text, live: { ...text.live, payload: { ...text.live.payload, scroll } } })));
    expect(await bridge.requestPresenting()).toEqual(events[2].view);
  });

  test("S33: a step with nothing to fill it from reconnects, and the first event then is whole", async () => {
    const timers = new ManualTimers();
    const bridge = createRemoteBridge({ streamPath: "/stream", retryMs: 2000, openStream: (p) => new FakeSource(p), timers });
    const events: RemoteEvent[] = [];
    await bridge.onRemote((e) => events.push(e));
    bridge.connect();
    FakeSource.last.open();
    FakeSource.last.send(step(0.1));
    expect(events).toEqual([]);
    expect(FakeSource.all[0].closed).toBe(true);
    timers.advance(2000);
    expect(FakeSource.all).toHaveLength(2);
  });
});

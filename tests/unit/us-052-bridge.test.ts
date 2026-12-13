// US-052: the tablet page's bridge (src/platform/remote.ts): reads the stream, retries on a timer
// the page injects, and has no method that sends anything.
import { beforeEach, describe, expect, test } from "vitest";
import { createRemoteBridge, type RemoteEvent } from "../../src/platform/remote";
import { FakeSource, ManualTimers } from "./helpers/tablet-fakes";

const RETRY = 2000;
const EVENT = { view: { audience: "black", live: null, keyboard: "on" }, stage: { width: 1920, height: 1080 }, build: "9.9.9-fixture" };

function setup() {
  const timers = new ManualTimers();
  const bridge = createRemoteBridge({ streamPath: "/stream", retryMs: RETRY, openStream: (p) => new FakeSource(p), timers });
  return { timers, bridge };
}

beforeEach(() => FakeSource.reset());

describe("US-052 bridge", () => {
  test("US-052-AC9: when the connection is lost it retries every 2 seconds, without limit, and the old source is closed each time", async () => {
    const { timers, bridge } = setup();
    const seen: boolean[] = [];
    await bridge.onConnection((c) => seen.push(c));
    bridge.connect();
    expect(FakeSource.all).toHaveLength(1);
    expect(FakeSource.last.path).toBe("/stream");
    FakeSource.last.open();
    expect(seen).toEqual([true]);
    FakeSource.last.fail();
    expect(seen).toEqual([true, false]);
    expect(FakeSource.all[0].closed).toBe(true);
    // Nothing is opened before the interval is up.
    timers.advance(RETRY - 1);
    expect(FakeSource.all).toHaveLength(1);
    timers.advance(1);
    expect(FakeSource.all).toHaveLength(2);
    // The server stays away: 50 more tries, each exactly 2 s after the failure of the last.
    for (let n = 3; n <= 52; n++) {
      FakeSource.last.fail();
      timers.advance(RETRY - 1);
      expect(FakeSource.all).toHaveLength(n - 1);
      timers.advance(1);
      expect(FakeSource.all).toHaveLength(n);
    }
    // Back: connected again, and exactly one retry timer is waiting for nothing.
    FakeSource.last.open();
    expect(seen[seen.length - 1]).toBe(true);
    expect(timers.waiting).toBe(0);
  });

  test("US-052-AC9: no second connection is opened while one is working, however often connect is called", () => {
    const { bridge } = setup();
    bridge.connect();
    bridge.connect();
    FakeSource.last.open();
    bridge.connect();
    expect(FakeSource.all).toHaveLength(1);
  });

  test("US-052-AC9: the current state comes with the reconnect: the first event after it reaches every listener", async () => {
    const { timers, bridge } = setup();
    const events: RemoteEvent[] = [];
    await bridge.onRemote((e) => events.push(e));
    bridge.connect();
    FakeSource.last.open();
    FakeSource.last.send(EVENT);
    FakeSource.last.fail();
    timers.advance(RETRY);
    FakeSource.last.open();
    FakeSource.last.send({ ...EVENT, stage: null });
    expect(events.map((e) => e.stage)).toEqual([{ width: 1920, height: 1080 }, null]);
    expect(events[0]).toEqual(EVENT);
  });

  test("US-052-AC9: an event that is not a well-formed remote view is ignored and the last picture stays", async () => {
    const { bridge } = setup();
    const events: RemoteEvent[] = [];
    await bridge.onRemote((e) => events.push(e));
    bridge.connect();
    FakeSource.last.open();
    FakeSource.last.send(EVENT);
    for (const bad of ["not json", "null", "[]", "{}", JSON.stringify({ view: null, stage: null }), JSON.stringify({ view: null, stage: null, build: 5 })]) FakeSource.last.send(bad);
    expect(events).toHaveLength(1);
    // A bad stage is carried as null (the page then uses the reference size, US-052-AC5).
    FakeSource.last.send({ view: null, stage: { width: -1, height: "x" }, build: "b" });
    expect(events[1].stage).toBeNull();
  });

  test("US-052-AC12: the bridge has no method that sends anything, and its wheel method does nothing", async () => {
    const { bridge } = setup();
    const names = Object.keys(bridge).sort();
    expect(names).toEqual(["close", "connect", "kind", "onConnection", "onPresenting", "onRemote", "requestPresenting", "sendWheel"]);
    for (const n of names) expect(/^(send(?!Wheel)|post|publish|write|put|set|apply)/i.test(n), n).toBe(false);
    const events: RemoteEvent[] = [];
    await bridge.onRemote((e) => events.push(e));
    bridge.connect();
    FakeSource.last.open();
    const before = events.length;
    await expect(bridge.sendWheel({ deltaY: 400, deltaMode: 0 })).resolves.toBeUndefined();
    expect(FakeSource.all).toHaveLength(1);
    expect(events).toHaveLength(before);
    expect(Object.isFrozen(bridge)).toBe(true);
  });

  test("US-052-AC12: onPresenting gives the view of every event and requestPresenting the last one (an AudienceBridge to read from)", async () => {
    const { bridge } = setup();
    const views: unknown[] = [];
    await bridge.onPresenting((v) => views.push(v));
    expect(await bridge.requestPresenting()).toBeNull();
    bridge.connect();
    FakeSource.last.open();
    FakeSource.last.send(EVENT);
    expect(views).toEqual([EVENT.view]);
    expect(await bridge.requestPresenting()).toEqual(EVENT.view);
  });

  test("US-052-AC9: close stops the reading: no more retries and no listener is called", async () => {
    const { timers, bridge } = setup();
    const seen: boolean[] = [];
    await bridge.onConnection((c) => seen.push(c));
    bridge.connect();
    FakeSource.last.open();
    FakeSource.last.fail();
    bridge.close();
    timers.advance(RETRY * 5);
    expect(FakeSource.all).toHaveLength(1);
    FakeSource.all[0].open();
    expect(seen).toEqual([true, false]);
  });
});

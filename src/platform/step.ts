/**
 * Steps of the presenting state (S33-lag, owner report 24 December 2026: a 438-page PDF made every
 * page turn send all 438 page images again, to the big screen and to the tablet server). A publish
 * that leaves large content as it was does not carry it: `kept` names the `live.payload` values that
 * are those of the state before it. Used between the host, the native side and the audience window
 * (`tauri.ts`; native half: `src-tauri/core/src/presenting.rs`), and by the tablets' stream
 * (`remote.ts`). Values are moved as they are; no string is touched (PRD "Text rule").
 */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export interface PresentingStep {
  /** The state without the payload values named in `kept`. */
  state: unknown;
  kept: string[];
}

/** A string shorter than this is sent as it is: leaving it out would save nothing. */
const KEEP_STRING_FROM = 1024;
const isLarge = (v: unknown) => Array.isArray(v) || (typeof v === "string" && v.length >= KEEP_STRING_FROM);

interface Live extends Obj {
  payload: Obj;
}
const liveOf = (state: unknown): Live | null => (isObj(state) && isObj(state.live) && isObj(state.live.payload) ? (state.live as Live) : null);

export function isStep(v: unknown): v is PresentingStep {
  return isObj(v) && Array.isArray(v.kept) && v.kept.every((k) => typeof k === "string") && "state" in v;
}

/**
 * `next` as a step after `prev`, or null when it has to be sent whole. A value is kept when it is
 * the very same object: the presenting reducer leaves what an action does not change in place, so
 * nothing is compared and the cost does not grow with the content.
 */
export function stepFrom(prev: unknown, next: unknown): PresentingStep | null {
  const [before, live] = [liveOf(prev), liveOf(next)];
  if (!before || !live || before.kind !== live.kind) return null;
  const kept = Object.keys(live.payload).filter((k) => isLarge(live.payload[k]) && live.payload[k] === before.payload[k]);
  if (kept.length === 0) return null;
  const payload = Object.fromEntries(Object.entries(live.payload).filter(([k]) => !kept.includes(k)));
  return { state: { ...(next as Obj), live: { ...live, payload } }, kept };
}

/** The whole state of a step after `prev`, or null when `prev` does not have what it keeps. */
export function fillKept(prev: unknown, step: PresentingStep): unknown {
  const [before, live] = [liveOf(prev), liveOf(step.state)];
  if (!before || !live || before.kind !== live.kind || !step.kept.every((k) => k in before.payload)) return null;
  const payload: Obj = { ...live.payload };
  for (const k of step.kept) payload[k] = before.payload[k];
  return { ...(step.state as Obj), live: { ...live, payload } };
}

/** What the native publish command takes: a whole state, or a step. */
export type PublishArgs = { state: unknown; kept?: string[] };

/**
 * Publishes states in order: whole the first time and whenever the content changes, else as steps.
 * A publish waits for the one before it, so a step never overtakes the whole state it needs. After
 * a refusal the state is sent whole.
 */
export function createPublisher(invoke: (args: PublishArgs) => Promise<void>): (state: unknown) => Promise<void> {
  let last: unknown = null;
  let waiting: Promise<void> | null = null;
  const send = async (state: unknown) => {
    const step = stepFrom(last, state);
    try {
      if (step) {
        try {
          await invoke({ ...step });
        } catch {
          await invoke({ state });
        }
      } else await invoke({ state });
      last = state;
    } catch (e) {
      last = null;
      throw e;
    }
  };
  return (state) => {
    const turn = waiting ? waiting.then(() => send(state)) : send(state);
    const settled: Promise<void> = turn.catch(() => undefined).then(() => {
      if (waiting === settled) waiting = null;
    });
    waiting = settled;
    return turn;
  };
}

export interface PresentingReceiver {
  /** The current state, asked for (it also serves the steps that follow). */
  request(): Promise<unknown>;
  /** A message of the presenting channel: a whole state or a step. `listener` gets whole states only. */
  receive(message: unknown, listener: (state: unknown) => void): void;
}

/** The receiving half, in the audience window. `ask` reads the whole current state. */
export function createReceiver(ask: () => Promise<unknown>): PresentingReceiver {
  let held: unknown = null;
  let asking: Promise<unknown> | null = null;
  // Counts messages taken in, so an answer asked for before a newer message never replaces it.
  let taken = 0;
  const request = async () => {
    const at = taken;
    const state = await ask();
    if (taken === at) held = state;
    return state;
  };
  return {
    request,
    receive(message, listener) {
      if (!isStep(message)) {
        held = message;
        taken++;
        listener(message);
        return;
      }
      const whole = fillKept(held, message);
      if (whole !== null) {
        held = whole;
        taken++;
        listener(whole);
        return;
      }
      // Loaded while live and the state it asked for is not here yet: ask (once) and show that.
      if (asking) return;
      const at = taken;
      asking = request();
      void asking
        .then((state) => {
          if (taken === at) listener(state);
        })
        .catch(() => undefined)
        .finally(() => (asking = null));
    },
  };
}

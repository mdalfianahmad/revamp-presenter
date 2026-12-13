// @vitest-environment jsdom
// Session 28: US-053 Tablet displays settings card, on the shipped host shell with the in-memory
// bridge's modelled tablet server. Sentences are written out as the PRD writes them.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import type { HostBridge, RemoteStatus } from "../../src/platform/bridge";
import { addresses, advance, applies, blur, card, connected, enter, field, inlineError, message, openTabletsCard, renderTabletsShell, savedConfig, saves, toggle, typeInto } from "./helpers/tablets-shell";
import { openAndSend, published } from "./helpers/displays-shell";

const PORT_INVALID = "Use a number from 1024 to 65535";
const NO_NETWORK = "This laptop is not on a network. Code REMOTE-NO-NETWORK.";
const portBusy = (n: number) => `Tablet displays could not start: port ${n} is used by another program. Code REMOTE-PORT.`;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("US-053-AC1: a Tablet displays card with a switch that saves remote.enabled and starts or stops the server; it starts at open without Settings", () => {
  test("US-053-AC1: Settings has the Tablet displays card; the switch saves remote.enabled and starts the server, and off saves false and stops it", async () => {
    const { mem } = await renderTabletsShell();
    const c = await openTabletsCard();
    expect(c.querySelector("h2")!.textContent).toBe("Tablet displays");
    expect(field("remote-enabled").checked).toBe(false);
    expect(mem.remoteRunning()).toBe(false);
    await toggle();
    expect(savedConfig(mem).remote.enabled).toBe(true);
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    expect(field("remote-enabled").checked).toBe(true);
    await toggle();
    expect(savedConfig(mem).remote.enabled).toBe(false);
    await waitFor(() => expect(mem.remoteRunning()).toBe(false));
    expect(mem.remoteAnnouncements()).toEqual(["announce revamp:8317", "withdraw"]);
  });

  test("US-053-AC1: when the app opens with remote.enabled true the server starts, with the saved port and name, and Settings is never opened", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 9123, name: "hall-a" }) });
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    expect(document.querySelector('[data-view="settings"]')).toBeNull();
    expect(document.querySelector('[data-card="tablets"]')).toBeNull();
    expect(mem.remoteAnnouncements()).toEqual(["announce hall-a:9123"]);
    expect(applies(mem)).toBe(1);
    // Opening Settings later does not apply it again.
    await openTabletsCard();
    expect(applies(mem)).toBe(1);
  });

  test("US-053-AC1: when the app opens with remote.enabled false (the default) nothing is started and the server is never asked", async () => {
    const { mem } = await renderTabletsShell();
    await advance(5000);
    expect(mem.remoteRunning()).toBe(false);
    expect(applies(mem)).toBe(0);
  });

  test("US-053-AC1: a saved port or name that breaks the rules (a hand-edited file) is never sent: the server starts with the default for it", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 80, name: "My Laptop" }) });
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    expect(mem.remoteAnnouncements()).toEqual(["announce revamp:8317"]);
    // The file is not rewritten by opening the app.
    expect(savedConfig(mem).remote).toEqual({ enabled: true, port: 80, name: "My Laptop" });
  });
});

describe("US-053-AC2: while running, one address per network as selectable text, and N tablets connected within 2 seconds", () => {
  test("US-053-AC2: one http://<address>:<port>/ per network, as text (not a field or link), after the name address", async () => {
    const { mem } = await renderTabletsShell({ remote: { addresses: ["192.168.1.10", "10.0.0.7"] } });
    await openTabletsCard();
    expect(addresses()).toEqual([]);
    await toggle();
    expect(addresses()).toEqual(["http://revamp.local:8317/", "http://192.168.1.10:8317/", "http://10.0.0.7:8317/"]);
    for (const el of card().querySelectorAll("[data-address-url]")) {
      expect(el.closest("input, textarea, a, select")).toBeNull();
      expect(el.getAttribute("data-selectable")).toBe("");
    }
    expect(connected()).toBe("0 tablets connected");
    void mem;
  });

  test("US-053-AC2: the count follows tablets joining and leaving (status events)", async () => {
    const { mem } = await renderTabletsShell();
    await openTabletsCard();
    await toggle();
    mem.setRemoteClients(3);
    await waitFor(() => expect(connected()).toBe("3 tablets connected"), { timeout: 2000 });
    mem.setRemoteClients(1);
    await waitFor(() => expect(connected()).toBe("1 tablet connected"), { timeout: 2000 });
    mem.setRemoteClients(0);
    await waitFor(() => expect(connected()).toBe("0 tablets connected"), { timeout: 2000 });
  });

  test("US-053-AC2: with no status event at all (a lost event), the count is right within 2 seconds of the change", async () => {
    let lost = false;
    const { mem } = await renderTabletsShell({
      override: (host: HostBridge) => ({
        onRemoteStatus: async (listener: (s: RemoteStatus) => void) => host.onRemoteStatus((s) => (lost ? undefined : listener(s))),
      }),
    });
    await openTabletsCard();
    await toggle();
    expect(connected()).toBe("0 tablets connected");
    lost = true;
    mem.setRemoteClients(4);
    await advance(1999);
    await advance(1);
    expect(connected()).toBe("4 tablets connected");
  });

  test("US-053-AC2: while off the card lists no address and no count", async () => {
    await renderTabletsShell();
    await openTabletsCard();
    expect(addresses()).toEqual([]);
    expect(connected()).toBeNull();
    expect(card().querySelector("svg[data-qr]")).toBeNull();
  });
});

describe("US-053-AC3: with no network the card says so, and the list refreshes at least every 5 seconds", () => {
  test("US-053-AC3: no network: the REMOTE-NO-NETWORK sentence and no address; once the laptop joins one the address appears within 5 seconds, with no event", async () => {
    const { mem } = await renderTabletsShell({ remote: { addresses: [] } });
    await openTabletsCard();
    await toggle();
    expect(message()).toBe(NO_NETWORK);
    expect(addresses()).toEqual([]);
    expect(card().querySelector("svg[data-qr]")).toBeNull();
    mem.setRemoteAddresses(["192.168.4.2"]);
    await advance(5000);
    expect(addresses()).toEqual(["http://revamp.local:8317/", "http://192.168.4.2:8317/"]);
    expect(message()).toBeNull();
    // And back: leaving the network shows the sentence again.
    mem.setRemoteAddresses([]);
    await advance(5000);
    expect(message()).toBe(NO_NETWORK);
    expect(addresses()).toEqual([]);
  });

  test("US-053-AC3: the refresh stops when Settings is left (no poll keeps running for the card)", async () => {
    const { mem } = await renderTabletsShell();
    await openTabletsCard();
    const before = vi.getTimerCount();
    expect(before).toBeGreaterThan(0);
    // Leave Settings: back to Home.
    (document.querySelector('[data-rail="home"]') as HTMLElement).click();
    await advance(10);
    expect(vi.getTimerCount()).toBeLessThan(before);
    void mem;
  });
});

describe("US-053-AC4: the port field accepts 1024 to 65535, saves on Enter or leaving the field, and moves a running server", () => {
  for (const bad of ["", "80", "70000", "abc", "1023", "65536", "8317.5", "-8317", " 8317", "8317 ", "+8317", "1e4", "٨٣١٧"]) {
    test(`US-053-AC4: "${bad}" shows the inline message and the saved port is unchanged, nothing is sent`, async () => {
      const { mem } = await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 9000, name: "revamp" }) });
      await openTabletsCard();
      await waitFor(() => expect(mem.remoteRunning()).toBe(true));
      const [s, a] = [saves(mem), applies(mem)];
      await typeInto("remote-port", bad);
      await enter("remote-port");
      expect(inlineError("remote-port")).toBe(PORT_INVALID);
      await blur("remote-port");
      expect(inlineError("remote-port")).toBe(PORT_INVALID);
      expect(savedConfig(mem).remote.port).toBe(9000);
      expect(saves(mem)).toBe(s);
      expect(applies(mem)).toBe(a);
      expect((await mem.host.remoteStatus()).port).toBe(9000);
    });
  }

  test("US-053-AC4: typing 9, 90, 900, 9000 saves nothing until Enter, then saves 9000 once", async () => {
    const { mem } = await renderTabletsShell();
    await openTabletsCard();
    const s = saves(mem);
    await typeInto("remote-port", "9000");
    expect(saves(mem)).toBe(s);
    expect(savedConfig(mem).remote.port).toBe(8317);
    await enter("remote-port");
    expect(saves(mem)).toBe(s + 1);
    expect(savedConfig(mem).remote.port).toBe(9000);
    expect(inlineError("remote-port")).toBeNull();
  });

  test("US-053-AC4: leaving the field saves a valid port; the edges 1024 and 65535 are accepted", async () => {
    const { mem } = await renderTabletsShell();
    await openTabletsCard();
    await typeInto("remote-port", "1024");
    await blur("remote-port");
    expect(savedConfig(mem).remote.port).toBe(1024);
    await typeInto("remote-port", "65535");
    await blur("remote-port");
    expect(savedConfig(mem).remote.port).toBe(65535);
  });

  test("US-053-AC4: a new port while running moves the server to it within 2 seconds, and the addresses follow", async () => {
    const { mem } = await renderTabletsShell();
    await openTabletsCard();
    await toggle();
    expect(addresses()).toContain("http://192.168.1.10:8317/");
    await typeInto("remote-port", "9100");
    await enter("remote-port");
    await waitFor(async () => expect((await mem.host.remoteStatus()).port).toBe(9100), { timeout: 2000 });
    expect(mem.remoteRunning()).toBe(true);
    expect(mem.remoteAnnouncements()).toEqual(["announce revamp:8317", "withdraw", "announce revamp:9100"]);
    await waitFor(() => expect(addresses()).toEqual(["http://revamp.local:9100/", "http://192.168.1.10:9100/"]), { timeout: 2000 });
  });

  test("US-053-AC4: a new port while off is saved and used when tablet displays are turned on", async () => {
    const { mem } = await renderTabletsShell();
    await openTabletsCard();
    await typeInto("remote-port", "9200");
    await enter("remote-port");
    expect(mem.remoteRunning()).toBe(false);
    await toggle();
    expect((await mem.host.remoteStatus()).port).toBe(9200);
  });
});

describe("US-053-AC5: REMOTE-PORT shows its sentence and no address", () => {
  test("US-053-AC5: a port used by another program: the sentence with the port, no address, no count, no code; another port then starts it", async () => {
    const { mem } = await renderTabletsShell({ remote: { busyPorts: [8317] } });
    await openTabletsCard();
    await toggle();
    expect(mem.remoteRunning()).toBe(false);
    expect(message()).toBe(portBusy(8317));
    expect(addresses()).toEqual([]);
    expect(connected()).toBeNull();
    expect(card().querySelector("svg[data-qr]")).toBeNull();
    // The switch stays on (the saved choice); a free port starts the server.
    expect(field("remote-enabled").checked).toBe(true);
    await typeInto("remote-port", "9300");
    await enter("remote-port");
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    expect(message()).toBeNull();
    expect(addresses()).toEqual(["http://revamp.local:9300/", "http://192.168.1.10:9300/"]);
  });
});

describe("US-053-AC8: turning tablet displays on or off, or changing the port, while live changes neither the presenting state nor the audience window", () => {
  test("US-053-AC8: on, port change and off while live leave the published state and the audience window exactly as they were", async () => {
    const { mem } = await renderTabletsShell();
    await openAndSend();
    const state = structuredClone(published(mem));
    expect(state.audience).toBe("live");
    const windows = structuredClone(mem.audienceWindows());
    const mutationsBefore = mem.mutations.filter((m) => m === "publishPresenting" || m === "audienceApply").length;
    await openTabletsCard();
    await toggle();
    await typeInto("remote-port", "9400");
    await enter("remote-port");
    await toggle();
    await advance(4000);
    expect(published(mem)).toEqual(state);
    expect(mem.audienceWindows()).toEqual(windows);
    expect(mem.mutations.filter((m) => m === "publishPresenting" || m === "audienceApply").length).toBe(mutationsBefore);
  });
});

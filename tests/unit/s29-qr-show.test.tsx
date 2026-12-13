// @vitest-environment jsdom
// S29-qr (Alfian's request, 13 December 2026): "Show on screen" in the Tablet displays card, on the
// shipped host shell with the in-memory bridge. jsdom has no 2D canvas, so the PNG module is
// replaced by one that names the address it was asked for; the drawn PNG itself is decoded in the
// browser test (tests/browser/s29-qr-screen.spec.ts) and the contract test.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { card, openTabletsCard, renderTabletsShell } from "./helpers/tablets-shell";
import { settle } from "./helpers/displays-shell";
import { TABLETS_CARD_STRINGS as S } from "../../src/settings/cards/tablets/strings";
import type { MemoryBridge } from "../../src/platform/memory";

vi.mock("../../src/settings/cards/tablets/qrImage", () => ({ qrScreenPng: (address: string) => `data:image/png;base64,${btoa(address)}` }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = () => card().querySelector<HTMLButtonElement>("[data-qr-show]");
const live = (mem: MemoryBridge) => mem.snapshot() as { audience: string; live: { kind: string; title: string; payload: { png?: string } } | null } | null;
const bar = (name: string) => document.querySelector<HTMLElement>(`[data-control-bar] [aria-label="${name}"], [data-control-bar] button[title="${name}"]`) ?? Array.from(document.querySelectorAll<HTMLElement>("[data-control-bar] button")).find((b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name)!;

describe("S29-qr: Show on screen", () => {
  test("S29-qr: US-057-AC3: pressing it sends the chosen address's code as an image through the normal Send, with the card's title", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 8317, name: "revamp" }) });
    await openTabletsCard();
    await waitFor(() => expect(show()).not.toBeNull());
    expect(show()!.textContent).toBe(S.showOnScreen);
    fireEvent.click(show()!);
    await settle();
    expect(live(mem)).toMatchObject({ audience: "live", live: { kind: "image", title: S.shownTitle, payload: { png: `data:image/png;base64,${btoa("http://revamp.local:8317/")}` } } });
    // The address chosen in the list is the one sent.
    fireEvent.click(card().querySelector('[data-address="http://192.168.1.10:8317/"]')!);
    fireEvent.click(show()!);
    await settle();
    expect(live(mem)?.live?.payload.png).toBe(`data:image/png;base64,${btoa("http://192.168.1.10:8317/")}`);
  });

  test("S29-qr: Black hides it, and Stop takes it off (as for any live content)", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 8317, name: "revamp" }) });
    await openTabletsCard();
    await waitFor(() => expect(show()).not.toBeNull());
    fireEvent.click(show()!);
    await settle();
    expect(live(mem)?.audience).toBe("live");
    fireEvent.click(bar("Black"));
    await settle();
    expect(live(mem)?.audience).toBe("black");
    fireEvent.click(bar("Stop"));
    await settle();
    expect(live(mem)).toMatchObject({ audience: "idle", live: null });
  });

  test("S29-qr: no button while tablet displays are off, on no network, or the port is in use (no address)", async () => {
    await renderTabletsShell({ remote: { addresses: [] } });
    await openTabletsCard();
    expect(show()).toBeNull(); // off
    cleanup();
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true), remote: { addresses: [] } });
    await openTabletsCard();
    await settle();
    expect(card().querySelector("[data-remote-message]")).not.toBeNull();
    expect(show()).toBeNull(); // running, no network: no address
    cleanup();
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true), remote: { busyPorts: [8317] } });
    await openTabletsCard();
    await settle();
    expect(show()).toBeNull(); // REMOTE-PORT: not running
  });
});

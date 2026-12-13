// @vitest-environment jsdom
// Session 28: US-057 QR code in the Tablet displays card, on the shipped host shell. The drawn code
// is read back from the card's own SVG (its modules painted and decoded with `jsqr`) and compared
// with the address character for character. The browser test decodes real screenshot pixels.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { addressRow, addresses, advance, card, decodeDrawnQr, enter, openTabletsCard, renderTabletsShell, toggle, typeInto } from "./helpers/tablets-shell";
import { settle } from "./helpers/displays-shell";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const pressed = () => Array.from(card().querySelectorAll("[data-address]")).filter((e) => e.getAttribute("aria-pressed") === "true").map((e) => e.getAttribute("data-address"));
const shownMark = () => Array.from(card().querySelectorAll("[data-address]")).filter((e) => e.querySelector("[data-address-shown]")).map((e) => e.getAttribute("data-address"));

describe("US-057-AC1: while running, a QR code of the name address, or of the first number address when there is none", () => {
  test("US-057-AC1: it decodes to exactly the name address", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 8317, name: "revamp" }) });
    await openTabletsCard();
    await waitFor(() => expect(addresses()[0]).toBe("http://revamp.local:8317/"));
    expect(decodeDrawnQr()).toBe("http://revamp.local:8317/");
  });

  test("US-057-AC1: a 32-character name and the highest port still decode exactly", async () => {
    const name = "abcdefghijklmnopqrstuvwxyz-12345";
    await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 65535, name }) });
    await openTabletsCard();
    await waitFor(() => expect(addresses()[0]).toBe(`http://${name}.local:65535/`));
    expect(decodeDrawnQr()).toBe(`http://${name}.local:65535/`);
  });

  test("US-057-AC1: with no name address (REMOTE-NAME) it decodes to the first number address", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true), remote: { nameFails: true, addresses: ["10.0.0.7", "192.168.1.10"] } });
    await openTabletsCard();
    await waitFor(() => expect(addresses()).toEqual(["http://10.0.0.7:8317/", "http://192.168.1.10:8317/"]));
    expect(decodeDrawnQr()).toBe("http://10.0.0.7:8317/");
  });

  test("US-057-AC1: no QR code while off, with REMOTE-PORT, or with no network", async () => {
    const { mem } = await renderTabletsShell({ remote: { busyPorts: [8317], addresses: [] } });
    await openTabletsCard();
    expect(card().querySelector("svg[data-qr]")).toBeNull();
    await toggle();
    expect(card().querySelector("svg[data-qr]")).toBeNull();
    await typeInto("remote-port", "9000");
    await enter("remote-port");
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    expect(card().querySelector("svg[data-qr]")).toBeNull(); // running, but on no network
  });

  test("US-057-AC1: a port change redraws the code for the new address", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true) });
    await openTabletsCard();
    await waitFor(() => expect(decodeDrawnQr()).toBe("http://revamp.local:8317/"));
    await typeInto("remote-port", "9001");
    await enter("remote-port");
    await waitFor(() => expect(decodeDrawnQr()).toBe("http://revamp.local:9001/"));
  });
});

describe("US-057-AC2: pressing a listed address makes the QR code decode to it, and marks it", () => {
  test("US-057-AC2: each address pressed in turn is what the code decodes to, and only it is marked", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true), remote: { addresses: ["192.168.1.10", "10.0.0.7"] } });
    await openTabletsCard();
    await waitFor(() => expect(addresses()).toHaveLength(3));
    expect(pressed()).toEqual(["http://revamp.local:8317/"]);
    for (const url of ["http://10.0.0.7:8317/", "http://192.168.1.10:8317/", "http://revamp.local:8317/"]) {
      fireEvent.click(addressRow(url));
      await settle();
      expect(decodeDrawnQr()).toBe(url);
      expect(pressed()).toEqual([url]);
      expect(shownMark()).toEqual([url]);
    }
  });

  test("US-057-AC2: Enter or Space on a focused address presses it (keyboard)", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true), remote: { addresses: ["192.168.1.10", "10.0.0.7"] } });
    await openTabletsCard();
    await waitFor(() => expect(addresses()).toHaveLength(3));
    fireEvent.keyDown(addressRow("http://10.0.0.7:8317/"), { key: "Enter" });
    await settle();
    expect(decodeDrawnQr()).toBe("http://10.0.0.7:8317/");
    fireEvent.keyDown(addressRow("http://192.168.1.10:8317/"), { key: " " });
    await settle();
    expect(decodeDrawnQr()).toBe("http://192.168.1.10:8317/");
  });

  test("US-057-AC2: a pressed address that goes away (the laptop left that network) falls back to the first address", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote.enabled = true), remote: { addresses: ["192.168.1.10", "10.0.0.7"] } });
    await openTabletsCard();
    await waitFor(() => expect(addresses()).toHaveLength(3));
    fireEvent.click(addressRow("http://10.0.0.7:8317/"));
    await settle();
    mem.setRemoteAddresses(["192.168.1.10"]);
    await advance(2000);
    expect(addresses()).toEqual(["http://revamp.local:8317/", "http://192.168.1.10:8317/"]);
    expect(decodeDrawnQr()).toBe("http://revamp.local:8317/");
    expect(pressed()).toEqual(["http://revamp.local:8317/"]);
  });
});

describe("US-057-AC3: drawn in the app, dark on white, a 4-module margin, at least 240 CSS pixels", () => {
  test("US-057-AC3: an SVG of one white square and one black path, no image, no link, no address to fetch; margin and size as required", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote.enabled = true) });
    await openTabletsCard();
    await waitFor(() => expect(card().querySelector("svg[data-qr]")).not.toBeNull());
    const svg = card().querySelector("svg[data-qr]")!;
    expect(svg.querySelectorAll("image, use, foreignObject, a, img").length).toBe(0);
    expect(svg.outerHTML).not.toMatch(/href|url\(|https?:\/\/(?!revamp\.local)/);
    expect(Number(svg.getAttribute("width"))).toBeGreaterThanOrEqual(240);
    expect(Number(svg.getAttribute("height"))).toBeGreaterThanOrEqual(240);
    const rect = svg.querySelector("rect")!;
    expect(rect.getAttribute("fill")).toBe("#ffffff");
    expect(svg.querySelector("path")!.getAttribute("fill")).toBe("#000000");
    const side = Number(svg.getAttribute("viewBox")!.split(" ")[2]);
    expect(rect.getAttribute("width")).toBe(String(side));
    // Every dark module sits at least 4 modules inside every edge.
    const xs: number[] = [];
    const ys: number[] = [];
    for (const m of svg.querySelector("path")!.getAttribute("d")!.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
      xs.push(Number(m[1]));
      ys.push(Number(m[2]));
    }
    expect(Math.min(...xs)).toBe(4);
    expect(Math.min(...ys)).toBe(4);
    expect(side - 1 - Math.max(...xs)).toBe(4);
    expect(side - 1 - Math.max(...ys)).toBe(4);
  });
});

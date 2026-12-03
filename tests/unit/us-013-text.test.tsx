// @vitest-environment jsdom
// US-013 text view, on the shipped host shell with a text-only page fixture.
import { describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DOA_JSON, TEXT_ONLY_JSON, jsonPage, openItem, pageNode, renderPagesShell } from "./helpers/pages-shell";
import { extractPage } from "../../src/pages/extract";
import { sanitizePageHtml } from "../../src/pages/sanitize";
import { TEXT_ZOOM } from "../../src/presenting/limits";

const URL_T = "https://www.example.test/qasidah";
const TEXT = extractPage(TEXT_ONLY_JSON, "application/json")!;

const zoomLabel = () => document.querySelector("[data-text-zoom]")?.textContent;
const smaller = () => screen.getByRole("button", { name: "Smaller text" }) as HTMLButtonElement;
const larger = () => screen.getByRole("button", { name: "Larger text" }) as HTMLButtonElement;
const body = () => document.querySelector<HTMLElement>("[data-text-body]")!;
/**
 * Synchronisation only (orchestrator ruling E2): wait until the view's "Send to screen" has
 * finished mounting. Its press handler is set in an effect; a click that lands after the commit
 * but before React runs that effect does nothing (seen under full-suite load). The rail Present
 * button is enabled by the same effect pass, so once it is enabled the press handler is set.
 */
const sendMounted = () => waitFor(() => expect(document.querySelector<HTMLButtonElement>('[data-rail="present"]')?.disabled).toBe(false));

async function openText(defaultZoom = 160, json = TEXT_ONLY_JSON, render?: "text") {
  const shell = await renderPagesShell({
    items: [pageNode("t", URL_T, render)],
    pages: jsonPage(URL_T, json),
    edit: (c) => {
      c.text.defaultZoom = defaultZoom;
    },
  });
  openItem("Page t");
  await waitFor(() => expect(document.querySelector('[data-page-state="text"]')).not.toBeNull());
  return shell;
}

describe("US-013 text view", () => {
  test("US-013-AC1: the text view opens at text.defaultZoom and shows the zoom as a percentage", async () => {
    await openText(200);
    expect(zoomLabel()).toBe("200%");
    expect(body().style.fontSize).toBe(`${(16 * 200) / 100}px`);
  });

  test("US-013-AC1: another default opens at that zoom", async () => {
    await openText(120);
    expect(zoomLabel()).toBe("120%");
  });

  test("US-013-AC2: A− and A+ change zoom in steps of 20 between 100 and 260", async () => {
    expect(TEXT_ZOOM).toEqual({ min: 100, max: 260, step: 20 });
    await openText(160);
    act(() => fireEvent.click(larger()));
    expect(zoomLabel()).toBe("180%");
    act(() => fireEvent.click(smaller()));
    act(() => fireEvent.click(smaller()));
    expect(zoomLabel()).toBe("140%");
  });

  test("US-013-AC2: A− is disabled at 100 and A+ at 260, and neither goes past its limit", async () => {
    await openText(160);
    for (let i = 0; i < 10; i++) act(() => fireEvent.click(smaller()));
    expect(zoomLabel()).toBe("100%");
    expect(smaller().disabled).toBe(true);
    expect(larger().disabled).toBe(false);
    for (let i = 0; i < 20; i++) act(() => fireEvent.click(larger()));
    expect(zoomLabel()).toBe("260%");
    expect(larger().disabled).toBe(true);
    expect(smaller().disabled).toBe(false);
  });

  test("US-013-AC3: Arabic runs are set right-to-left, in Arabic, inside the host text column", async () => {
    await openText();
    const arabic = Array.from(body().querySelectorAll('span[dir="rtl"][lang="ar"]'));
    expect(arabic.length).toBeGreaterThan(0);
    expect(arabic.every((s) => /[؀-ۿ]/.test(s.textContent ?? ""))).toBe(true);
    expect(body().closest("[data-host-text-column]")).not.toBeNull();
    // Text exactly as stored.
    const stored = new DOMParser().parseFromString(TEXT.html, "text/html").body.textContent;
    expect(body().textContent).toBe(stored);
  });

  test("US-013-AC4: Send to screen sends kind text with the sanitised content, the current zoom and scroll 0", async () => {
    const { mem } = await openText(160);
    act(() => fireEvent.click(larger()));
    act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));
    expect(mem.snapshot()).toMatchObject({
      audience: "live",
      live: { kind: "text", title: "Page t", payload: { html: sanitizePageHtml(TEXT.html, TEXT.images), zoom: 180, scroll: 0 } },
    });
    const html = (mem.snapshot() as { live: { payload: { html: string } } }).live.payload.html;
    expect(html).not.toContain("<a");
    expect(html).not.toContain("style=");
  });

  test("US-013-AC4: a page forced to text sends its text (no slide images in the payload)", async () => {
    const { mem } = await openText(160, DOA_JSON, "text");
    await sendMounted();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));
    const live = (mem.snapshot() as { live: { kind: string; payload: { html: string } } }).live;
    expect(live.kind).toBe("text");
    expect(live.payload.html).toContain("Doa before studying");
  });

  test("US-013-AC5: changing zoom in the host view after sending does not change the live zoom", async () => {
    const { mem, published } = await openText(160);
    await sendMounted();
    act(() => fireEvent.click(screen.getByRole("button", { name: "Send to screen" })));
    const sent = published.length;
    act(() => fireEvent.click(larger()));
    act(() => fireEvent.click(larger()));
    expect(zoomLabel()).toBe("200%");
    expect(mem.snapshot()).toMatchObject({ live: { payload: { zoom: 160 } } });
    expect(published.length).toBe(sent);
  });
});

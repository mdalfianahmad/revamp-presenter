// @vitest-environment jsdom
// US-015 page fetch failures and US-011-AC1/AC6/AC7 on the shipped host shell (in-memory bridge).
import { afterEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DOA_HTML, DOA_JSON, HTML_TYPE, JSON_TYPE, jsonPage, openItem, pageNode, renderPagesShell } from "./helpers/pages-shell";
import { jsonUrl } from "../../src/pages/url";

const URL_A = "https://www.example.test/doa";
const pageState = () => document.querySelector("[data-page-state]")?.getAttribute("data-page-state");
const errorText = () => document.querySelector("[data-page-error]")?.textContent ?? null;
const waitState = (s: string) => waitFor(() => expect(pageState()).toBe(s));

const LIVE_SEED = {
  audience: "live",
  live: { kind: "slides", title: "Earlier", payload: { images: ["https://images.squarespace-cdn.com/a/One.png"], index: 0 } },
  keyboard: "on",
  idleScreen: "revamp",
};

afterEach(() => vi.restoreAllMocks());

describe("US-011-AC1: pages are fetched by the native side", () => {
  test("US-011-AC1: opening a page asks the bridge for it and never calls fetch() or XMLHttpRequest in the page", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const { mem } = await renderPagesShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, DOA_JSON) });
    openItem("Page a");
    await waitState("slides");
    expect(mem.fetchCalls()).toEqual([jsonUrl(URL_A)]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrOpen).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  test("US-011-AC1: when the JSON form has no main content, the HTML page is fetched (also through the bridge)", async () => {
    const { mem } = await renderPagesShell({
      items: [pageNode("a", URL_A)],
      pages: { [jsonUrl(URL_A)]: { status: 200, contentType: HTML_TYPE, body: "<html><body>not json</body></html>" }, [URL_A]: { status: 200, contentType: HTML_TYPE, body: DOA_HTML } },
    });
    openItem("Page a");
    await waitState("slides");
    expect(mem.fetchCalls()).toEqual([jsonUrl(URL_A), URL_A]);
  });
});

describe("US-011-AC6: other schemes are refused", () => {
  test("US-011-AC6: a file: link shows PAGE-URL-SCHEME and no request is made", async () => {
    const { mem } = await renderPagesShell({ items: [pageNode("f", "file:///etc/passwd")] });
    openItem("Page f");
    await waitState("error");
    expect(errorText()).toContain("Code PAGE-URL-SCHEME.");
    expect(mem.fetchCalls()).toEqual([]);
    expect(mem.logLines().filter((l) => l.includes("PAGE-URL-SCHEME"))).toHaveLength(1);
  });
});

describe("US-015 page fetch failures", () => {
  test("US-015-AC1: no network and no cached copy shows PAGE-OFFLINE", async () => {
    await renderPagesShell({ items: [pageNode("a", URL_A)], pages: { [jsonUrl(URL_A)]: { error: "offline" } } });
    openItem("Page a");
    await waitState("error");
    expect(errorText()).toBe("This page needs internet and has not been saved for offline. Code PAGE-OFFLINE.");
  });

  test("US-015-AC1: no network, but the page was fetched earlier in this run: the kept copy is shown instead", async () => {
    const { mem } = await renderPagesShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, DOA_JSON) });
    openItem("Page a");
    await waitState("slides");
    act(() => fireEvent.click(screen.getByRole("button", { name: "Back" })));
    mem.setPage(jsonUrl(URL_A), { error: "offline" });
    openItem("Page a");
    await waitState("slides");
    expect(errorText()).toBeNull();
  });

  test("US-015-AC2: HTTP 404 shows PAGE-404 with the URL", async () => {
    const { mem } = await renderPagesShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, "not found", 404) });
    openItem("Page a");
    await waitState("error");
    expect(errorText()).toBe("This page was not found. Check its link in Settings. Code PAGE-404.");
    expect(document.querySelector("[data-page-error-url]")?.textContent).toBe(URL_A);
    expect(mem.logLines()).toEqual([expect.stringMatching(/ PAGE-404 url=https:\/\/www\.example\.test\/doa status=404/)]);
  });

  test("US-015-AC3: a timeout shows PAGE-FETCH-TIMEOUT with a Retry button that fetches again", async () => {
    const { mem } = await renderPagesShell({ items: [pageNode("a", URL_A)], pages: { [jsonUrl(URL_A)]: { error: "timeout" } } });
    openItem("Page a");
    await waitState("error");
    expect(errorText()).toBe("The page took too long to load. Code PAGE-FETCH-TIMEOUT.");
    expect(mem.fetchCalls()).toHaveLength(1);
    mem.setPage(jsonUrl(URL_A), { status: 200, contentType: JSON_TYPE, body: DOA_JSON });
    act(() => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    await waitState("slides");
    expect(mem.fetchCalls()).toEqual([jsonUrl(URL_A), jsonUrl(URL_A)]);
  });

  test("US-015-AC3: only the timeout offers Retry", async () => {
    await renderPagesShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, "x", 404) });
    openItem("Page a");
    await waitState("error");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  test("US-015-AC4: a page with no title, no text and no images shows PAGE-EMPTY", async () => {
    const body = JSON.stringify({ mainContent: "<div><p> </p><script>x()</script></div>", collection: { title: "" } });
    await renderPagesShell({ items: [pageNode("a", URL_A)], pages: jsonPage(URL_A, body) });
    openItem("Page a");
    await waitState("error");
    expect(errorText()).toBe("Nothing readable was found on this page. Code PAGE-EMPTY.");
  });

  test("US-015-AC4: an HTML page with nothing readable shows PAGE-EMPTY too", async () => {
    await renderPagesShell({
      items: [pageNode("a", URL_A)],
      pages: { [jsonUrl(URL_A)]: { status: 200, contentType: HTML_TYPE, body: "" }, [URL_A]: { status: 200, contentType: HTML_TYPE, body: "<html><head></head><body><nav>menu</nav></body></html>" } },
    });
    openItem("Page a");
    await waitState("error");
    expect(errorText()).toContain("Code PAGE-EMPTY.");
  });

  test("US-015-AC2: any other HTTP error is shown with its own code, not as an empty page", async () => {
    await renderPagesShell({
      items: [pageNode("a", URL_A)],
      pages: { [jsonUrl(URL_A)]: { status: 503, contentType: HTML_TYPE, body: "busy" }, [URL_A]: { status: 503, contentType: HTML_TYPE, body: "busy" } },
    });
    openItem("Page a");
    await waitState("error");
    expect(errorText()).toBe("The website could not send this page right now. Code PAGE-HTTP.");
  });

  test("US-015-AC5: a failure in the host view never changes presenting state", async () => {
    const failures: Record<string, () => Record<string, unknown>> = {
      offline: () => ({ [jsonUrl(URL_A)]: { error: "offline" } }),
      notFound: () => jsonPage(URL_A, "x", 404),
      timeout: () => ({ [jsonUrl(URL_A)]: { error: "timeout" } }),
      empty: () => jsonPage(URL_A, JSON.stringify({ mainContent: "", collection: { title: "" } })),
    };
    for (const make of Object.values(failures)) {
      const { mem, published, unmount } = await renderPagesShell({ seed: LIVE_SEED, items: [pageNode("a", URL_A)], pages: make() as never });
      await waitFor(() => expect(document.querySelector('[data-audience-screen="live"]')).not.toBeNull());
      const before = mem.snapshot();
      const publishedBefore = published.length;
      openItem("Page a");
      await waitState("error");
      expect(mem.snapshot()).toEqual(before);
      expect(published.length).toBe(publishedBefore);
      expect(mem.mutations.filter((m) => m === "publishPresenting")).toHaveLength(publishedBefore);
      unmount();
    }
  });
});

describe("US-015: the failure states offer no Send", () => {
  test("US-015: Send to screen is disabled while the page is in a failure state", async () => {
    await renderPagesShell({ items: [pageNode("a", URL_A)], pages: { [jsonUrl(URL_A)]: { error: "offline" } } });
    openItem("Page a");
    await waitState("error");
    const send = screen.getByRole("button", { name: "Send to screen" });
    expect(send).toHaveProperty("disabled", true);
  });
});

// @vitest-environment jsdom
// US-009-AC5: an auto page's tag follows what the fetch found (session 5's PageStore).
import { describe, expect, test } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DOA_JSON, TEXT_ONLY_JSON, jsonPage, openItem, pageNode, renderPagesShell } from "./helpers/pages-shell";

const URL_A = "https://www.example.test/doa";
const URL_T = "https://www.example.test/qasidah";
const tag = (label: string) => document.querySelector(`[data-view="list"] [data-label="${label}"] [data-row-tag]`)?.textContent;
const back = () => act(() => fireEvent.click(screen.getByRole("button", { name: "Back" })));

describe("US-009-AC5 tag of an auto page", () => {
  test("US-009-AC5: an auto page shows Page before its first fetch, then Slides when slides were found", async () => {
    await renderPagesShell({ items: [pageNode("a", URL_A), pageNode("t", URL_T)], pages: { ...jsonPage(URL_A, DOA_JSON), ...jsonPage(URL_T, TEXT_ONLY_JSON) } });
    openItem("Page a");
    back();
    // `openItem` navigated; we are back on the list now. The other row was never fetched.
    await waitFor(() => expect(tag("Page a")).toBe("Slides"));
    expect(tag("Page t")).toBe("Page");
  });

  test("US-009-AC5: before any fetch both auto pages read Page; a text page still reads Page after its fetch", async () => {
    await renderPagesShell({ items: [pageNode("a", URL_A), pageNode("t", URL_T)], pages: { ...jsonPage(URL_A, DOA_JSON), ...jsonPage(URL_T, TEXT_ONLY_JSON) } });
    act(() => fireEvent.click(screen.getByRole("button", { name: "REVAMP" })));
    act(() => fireEvent.click(screen.getByRole("button", { name: "READ" })));
    expect(tag("Page a")).toBe("Page");
    expect(tag("Page t")).toBe("Page");
    openItem("Page t");
    await waitFor(() => expect(document.querySelector('[data-page-state="text"]')).not.toBeNull());
    back();
    expect(tag("Page t")).toBe("Page");
    expect(tag("Page a")).toBe("Page");
  });

  test("US-009-AC5: a forced render keeps its own tag whatever was found", async () => {
    await renderPagesShell({ items: [pageNode("s", URL_T, "slides"), pageNode("x", URL_A, "text")], pages: { ...jsonPage(URL_A, DOA_JSON), ...jsonPage(URL_T, TEXT_ONLY_JSON) } });
    openItem("Page x");
    await waitFor(() => expect(document.querySelector('[data-page-state="text"]')).not.toBeNull());
    back();
    expect(tag("Page x")).toBe("Page");
    expect(tag("Page s")).toBe("Slides");
  });
});

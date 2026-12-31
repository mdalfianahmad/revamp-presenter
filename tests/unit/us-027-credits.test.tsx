// @vitest-environment jsdom
// US-027: the About card credits Tanzil and Saheeh International, links to tanzil.net through
// the OS browser (bridge `openExternal`), and "View notice" shows the bundled notice in full.
import { describe, expect, test } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { DATA_FILES, TANZIL_URL } from "../../src/quran/files";
import { repoBytes } from "./helpers/quran-data";
import { renderQuranShell } from "./helpers/quran-shell";
import { openTabId } from "./helpers/tabs";

async function openAbout() {
  const shell = await renderQuranShell();
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("about");
  const card = document.querySelector('[data-settings-card="about"]');
  expect(card).not.toBeNull();
  return { shell, card: card! };
}

describe("US-027 Tanzil credit and notice", () => {
  test("US-027-AC1: the About card shows the Quran text credit with a link to https://tanzil.net that opens in the system browser", async () => {
    const { shell, card } = await openAbout();
    const row = card.querySelector("[data-credit=text]")!;
    expect(row.textContent).toContain("Quran text: Tanzil Project, Uthmani, version 1.1");
    const link = row.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("https://tanzil.net");
    expect(TANZIL_URL).toBe("https://tanzil.net");
    // A click goes to the OS browser through the bridge; the webview itself does not navigate.
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    await waitFor(() => expect(shell.mem.externalOpens()).toEqual(["https://tanzil.net"]));
  });

  test("US-027-AC1: the bridge opens only https links", async () => {
    const { shell } = await openAbout();
    await expect(shell.mem.host.openExternal("http://tanzil.net")).rejects.toThrow("OPEN-URL");
    await expect(shell.mem.host.openExternal("javascript:alert(1)")).rejects.toThrow("OPEN-URL");
    await expect(shell.mem.host.openExternal("file:///etc/passwd")).rejects.toThrow("OPEN-URL");
  });

  test("US-027-AC2: the About card shows the translation credit", async () => {
    const { card } = await openAbout();
    expect(card.querySelector("[data-credit=translation]")!.textContent).toBe("Translation: Saheeh International, from Tanzil.net");
  });

  test("US-027-AC3: View notice shows the full text of the bundled notice, exactly as stored", async () => {
    const { card } = await openAbout();
    expect(card.querySelector("[data-tanzil-notice]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View notice" }));
    await waitFor(() => expect(card.querySelector("[data-tanzil-notice]")).not.toBeNull());
    const shown = card.querySelector("[data-tanzil-notice]")!.textContent!;
    const stored = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(repoBytes(DATA_FILES.notice));
    expect(shown).toBe(stored);
    expect(shown.length).toBeGreaterThan(200);
  });
});

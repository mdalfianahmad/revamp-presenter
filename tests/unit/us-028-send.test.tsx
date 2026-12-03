// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AudienceApp } from "../../src/audience/main";
import { createMemoryBridge } from "../../src/platform/memory";
import { INITIAL_PRESENTING, presentingReducer } from "../../src/presenting/reducer";
import { setSecondDisplay } from "../../src/presenting/screen";
import type { AudienceView, PresentingState } from "../../src/presenting/types";
import { click, crumbs } from "./helpers/render-shell";
import { fixture, FIXTURES, IDLE, liveState } from "./helpers/presenting";
import { fixtureContent, held, publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

const SEND = "Send to screen";
const DISPLAY_NONE = "No screen to send to. Connect a display or turn on the big-window option. Code DISPLAY-NONE.";

afterEach(() => {
  resetFixtures();
  setSecondDisplay(true);
});

/** Open the CLASS page "Doa after class" (a `page` node: the fixture view). */
function openPage() {
  click("REVAMP");
  click("CLASS");
  click("Doa after class");
}
/** Open the REMIND pdf node (the second fixture view). */
function openPdf() {
  click("REVAMP");
  click("REMIND");
}

const snap = (mem: { snapshot(): unknown }) => mem.snapshot() as AudienceView;

async function audienceHtml(mem: ReturnType<typeof createMemoryBridge>) {
  const r = render(<AudienceApp bridge={mem.audience} />);
  await waitFor(() => expect(r.container.querySelector("[data-audience-screen]")).not.toBeNull());
  const html = r.container.innerHTML;
  r.unmount();
  return html;
}

describe("US-028 Send to screen: reducer", () => {
  test("US-028-AC2: send from idle sets audience live with a copy of the content", () => {
    const content = fixture("slides");
    const next = presentingReducer(INITIAL_PRESENTING, { type: "send", content, screenAvailable: true });
    expect(next.audience).toBe("live");
    expect(next.live).toEqual(FIXTURES.slides);
    expect(next.live).not.toBe(content);
    expect(next.live!.payload).not.toBe(content.payload);
  });

  test("US-028-AC3: changing the sent object afterwards does not change the live snapshot", () => {
    const content = fixture("text");
    const next = presentingReducer(INITIAL_PRESENTING, { type: "send", content, screenAvailable: true });
    (content.payload as { zoom: number }).zoom = 260;
    (content.payload as { scroll: number }).scroll = 1;
    content.title = "changed";
    expect(next.live).toEqual(FIXTURES.text);
  });

  test("US-028-AC4: send while live replaces the live content in one step", () => {
    const a = presentingReducer(INITIAL_PRESENTING, { type: "send", content: fixture("slides"), screenAvailable: true });
    const b = presentingReducer(a, { type: "send", content: fixture("image"), screenAvailable: true });
    expect(b).toEqual({ audience: "live", live: FIXTURES.image, keyboard: "on" });
  });

  test("US-028-AC5: send while black makes the new content live (visible)", () => {
    const black: PresentingState = liveState("slides", "black");
    const next = presentingReducer(black, { type: "send", content: fixture("text"), screenAvailable: true });
    expect(next.audience).toBe("live");
    expect(next.live).toEqual(FIXTURES.text);
  });

  test("US-028-AC6: only the five content kinds can be sent; menus, lists, Settings, banners and errors are refused", () => {
    const refused = [
      { kind: "menu", title: "REVAMP", payload: { children: [] } },
      { kind: "list", title: "READ", payload: { items: [] } },
      { kind: "settings", title: "Settings", payload: {} },
      { kind: "banner", title: "Update", payload: { text: "Version 0.2.0 is available" } },
      { kind: "error", title: "Error", payload: { message: DISPLAY_NONE } },
      { kind: "text", title: "T", payload: { html: 1, zoom: 160, scroll: 0 } },
      { kind: "slides", title: "S", payload: { images: [], index: 0 } },
      { kind: "image", title: "I", payload: { png: "https://example.test/x.png" } },
      null,
      "text",
    ];
    for (const start of [INITIAL_PRESENTING, liveState("slides"), liveState("pdf", "black")]) {
      for (const content of refused) {
        expect(presentingReducer(start, { type: "send", content, screenAvailable: true })).toBe(start);
      }
    }
  });

  test("US-028-AC8: with no screen to send to, send leaves the state idle", () => {
    const next = presentingReducer(INITIAL_PRESENTING, { type: "send", content: fixture("slides"), screenAvailable: false });
    expect(next).toBe(INITIAL_PRESENTING);
    expect(next).toEqual(IDLE);
  });
});

describe("US-028 Send to screen: host and audience", () => {
  test("US-028-AC2: Send sets audience live with a snapshot of the viewed content; the audience page renders it", async () => {
    const shell = await renderPresentingShell();
    openPage();
    click(SEND);
    const s = snap(shell.mem);
    expect(s.audience).toBe("live");
    expect(s.live).toEqual({ ...FIXTURES.slides, title: "Doa after class" });
    const html = await audienceHtml(shell.mem);
    expect(html).toContain(`src="${FIXTURES.slides.payload.images[0]}"`);
    expect(html).toContain('data-audience-screen="live"');
  });

  for (const kind of ["slides", "pdf", "text", "quran", "image"] as const) {
    test(`US-028-AC2: Send works for the ${kind} kind`, async () => {
      fixtureContent.page = kind;
      const shell = await renderPresentingShell();
      openPage();
      click(SEND);
      expect(snap(shell.mem).live).toEqual({ ...FIXTURES[kind], title: "Doa after class" });
      expect(await audienceHtml(shell.mem)).toContain(`data-audience-kind="${kind}"`);
    });
  }

  test("US-028-AC3: after Send, navigating, changing slide, scrolling, zooming or ticking verses in the host leaves the audience unchanged", async () => {
    fixtureContent.page = "text";
    const shell = await renderPresentingShell();
    openPage();
    click(SEND);
    const sent = structuredClone(snap(shell.mem));
    const before = await audienceHtml(shell.mem);
    const count = publishes(shell.mem);
    // Host view changes: its private state, and the very object it sent.
    fireEvent.click(document.querySelector("[data-host-change]")!);
    const mine = held.page.payload as { zoom: number; scroll: number; html: string };
    mine.zoom = 260;
    mine.scroll = 0.9;
    mine.html = "<p>changed in the host</p>";
    fixtureContent.page = "quran";
    // Navigation everywhere.
    click("Back");
    click("Back");
    click("Home");
    click("Quran");
    click("Sunnah");
    click("Settings");
    click("Home");
    openPdf();
    fireEvent.click(document.querySelector("[data-host-change]")!);
    expect(snap(shell.mem)).toEqual(sent);
    expect(publishes(shell.mem)).toBe(count);
    expect(await audienceHtml(shell.mem)).toBe(before);
  });

  test("US-028-AC3: ticking verses in a Quran host view after Send leaves the live verses unchanged", async () => {
    fixtureContent.page = "quran";
    const shell = await renderPresentingShell();
    openPage();
    click(SEND);
    const sent = structuredClone(snap(shell.mem));
    const verses = (held.page.payload as { verses: unknown[] }).verses;
    verses.push({ surah: 67, ayah: 3, arabic: "ٱلَّذِى" });
    verses.splice(0, 1);
    expect(snap(shell.mem)).toEqual(sent);
  });

  test("US-028-AC4: Send on other content while live replaces it in one step: no idle or host frame in the audience state sequence", async () => {
    const shell = await renderPresentingShell();
    openPage();
    click(SEND);
    click("Home");
    openPdf();
    const from = shell.published.length;
    click(SEND);
    const after = shell.published.slice(from) as AudienceView[];
    expect(after).toHaveLength(1);
    expect(after[0].audience).toBe("live");
    expect(after[0].live).toEqual({ ...FIXTURES.pdf, title: "REMIND" });
    const all = shell.published as AudienceView[];
    const firstLive = all.findIndex((s) => s.audience === "live");
    expect(all.slice(firstLive).map((s) => s.audience)).toEqual(["live", "live"]);
    expect(all.slice(firstLive).map((s) => s.live?.kind)).toEqual(["slides", "pdf"]);
  });

  test("US-028-AC5: Send while black makes the new content visible", async () => {
    const shell = await renderPresentingShell({ seed: { ...liveState("slides", "black"), idleScreen: "revamp" } });
    expect(snap(shell.mem).audience).toBe("black");
    openPdf();
    click(SEND);
    expect(snap(shell.mem).audience).toBe("live");
    expect(snap(shell.mem).live?.kind).toBe("pdf");
    const html = await audienceHtml(shell.mem);
    expect(html).toContain(`src="${FIXTURES.pdf.payload.pages[0]}"`);
    expect(html).not.toContain('data-audience-screen="black"');
  });

  test("US-028-AC6: menus, lists, Settings, banners and error messages never reach any audience state", async () => {
    const shell = await renderPresentingShell({ edit: (c) => (c.display.fallbackWindow = false) });
    // Error message shown in the host (no screen), then a real session of browsing and sending.
    setSecondDisplay(false);
    openPage();
    click(SEND);
    expect(screen.getByRole("alert").textContent).toBe(DISPLAY_NONE);
    setSecondDisplay(true);
    click(SEND);
    click("Home");
    for (const programme of ["REVAMP", "RELITE", "BTB"]) {
      click(programme);
      click("Home");
    }
    click("REVAMP");
    click("READ");
    click("Settings");
    click("Home");
    const labels = ["REVAMP", "RELITE", "BTB", "READ", "NOR", "CLASS", "Settings", "Resource links", DISPLAY_NONE, "Code DISPLAY-NONE"];
    for (const s of shell.published as AudienceView[]) {
      expect(["idle", "live", "black"]).toContain(s.audience);
      if (s.live) expect(["slides", "pdf", "text", "quran", "image"]).toContain(s.live.kind);
      const json = JSON.stringify(s);
      for (const label of labels) expect(json.includes(`"${label}"`) || json.includes(label), label).toBe(false);
      expect(Object.keys(s).sort()).toEqual(["audience", "idleScreen", "keyboard", "live"]);
    }
  });

  test("US-028-AC8: with no second display and the big-window option off, Send shows DISPLAY-NONE and state stays idle", async () => {
    const shell = await renderPresentingShell({ edit: (c) => (c.display.fallbackWindow = false) });
    setSecondDisplay(false);
    openPage();
    const count = publishes(shell.mem);
    click(SEND);
    expect(screen.getByRole("alert").textContent).toBe(DISPLAY_NONE);
    expect(snap(shell.mem).audience).toBe("idle");
    expect(snap(shell.mem).live).toBeNull();
    expect(publishes(shell.mem)).toBe(count);
    expect(shell.mem.logLines()).toEqual(["2026-12-03T10:00:00.000Z DISPLAY-NONE"]);
  });

  test("US-028-AC8: Send works with no second display when the big-window option is on, and with a display when it is off", async () => {
    setSecondDisplay(false);
    const a = await renderPresentingShell();
    openPage();
    click(SEND);
    expect(snap(a.mem).audience).toBe("live");
    expect(screen.queryByRole("alert")).toBeNull();
    a.unmount();
    setSecondDisplay(true);
    const b = await renderPresentingShell({ edit: (c) => (c.display.fallbackWindow = false) });
    openPage();
    click(SEND);
    expect(snap(b.mem).audience).toBe("live");
  });
});

describe("Presenting state survives host navigation and config edits", () => {
  test("US-010-AC5: navigating with the rail, Back or Home never changes presenting state", async () => {
    const shell = await renderPresentingShell();
    openPage();
    click(SEND);
    const sent = structuredClone(snap(shell.mem));
    const count = publishes(shell.mem);
    click("Back");
    click("Back");
    click("Home");
    for (const rail of ["Quran", "Sunnah", "Settings", "Home"]) click(rail);
    openPdf();
    click("Back");
    expect(crumbs()).toEqual(["Home", "REVAMP"]);
    expect(snap(shell.mem)).toEqual(sent);
    expect(publishes(shell.mem)).toBe(count);
  });

  test("US-010-AC5: navigating while idle publishes nothing", async () => {
    const shell = await renderPresentingShell();
    const count = publishes(shell.mem);
    openPage();
    click("Home");
    for (const rail of ["Quran", "Sunnah", "Settings", "Home"]) click(rail);
    expect(publishes(shell.mem)).toBe(count);
    expect(snap(shell.mem).audience).toBe("idle");
  });

  test("US-041-AC7: editing the node whose content is live does not change the live content", async () => {
    const shell = await renderPresentingShell();
    openPage();
    click(SEND);
    const sent = structuredClone(snap(shell.mem));
    expect(sent.live?.title).toBe("Doa after class");
    await act(async () => {
      await shell.store().update((draft) => {
        const node = draft.resources.children[0] as { children: { id: string; children?: { id: string; label: string; url: string }[] }[] };
        const cls = node.children.find((c) => c.id === "class")!;
        for (const p of cls.children!) {
          p.label = "Renamed while live";
          p.url = "https://www.revamp.sg/renamed";
        }
      });
    });
    await waitFor(() => expect(crumbs()).toContain("Renamed while live"));
    expect(snap(shell.mem)).toEqual(sent);
    expect(await audienceHtml(shell.mem)).not.toContain("Renamed while live");
  });
});

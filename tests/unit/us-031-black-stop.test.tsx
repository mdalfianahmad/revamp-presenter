// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { fireEvent, render, waitFor, within } from "@testing-library/react";
import { AudienceApp } from "../../src/audience/main";
import type { createMemoryBridge } from "../../src/platform/memory";
import { INITIAL_PRESENTING, presentingReducer } from "../../src/presenting/reducer";
import { setTextMeasure } from "../../src/presenting/metrics";
import type { AudienceView } from "../../src/presenting/types";
import { click } from "./helpers/render-shell";
import { FIXTURES, IDLE, liveState, view } from "./helpers/presenting";
import { publishes, renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

afterEach(() => {
  resetFixtures();
  setTextMeasure(null);
});

const snap = (mem: { snapshot(): unknown }) => mem.snapshot() as AudienceView;
const rail = (id: string) => document.querySelector<HTMLButtonElement>(`[data-rail="${id}"]`)!;
const barBlack = () => document.querySelector<HTMLButtonElement>("[data-control-bar] [data-black-control]");

async function audience(mem: ReturnType<typeof createMemoryBridge>) {
  const r = render(<AudienceApp bridge={mem.audience} />);
  await waitFor(() => expect(r.container.querySelector("[data-audience-screen]")).not.toBeNull());
  const root = r.container.querySelector("[data-audience-screen]")!;
  const out = { screen: root.getAttribute("data-audience-screen"), imgs: root.querySelectorAll("img").length, text: root.textContent, html: root.outerHTML };
  r.unmount();
  return out;
}

describe("US-031 Black, Stop and the rail Present button", () => {
  test("US-031-AC1: Black makes the audience fully black with no logo", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("slides")) });
    fireEvent.click(barBlack()!);
    expect(snap(shell.mem).audience).toBe("black");
    const a = await audience(shell.mem);
    expect(a).toMatchObject({ screen: "black", imgs: 0, text: "" });
    expect(a.html).not.toContain("audience-plate");
  });

  test("US-031-AC1: Black again restores the same content at the same page, scroll and zoom", async () => {
    setTextMeasure(() => ({ viewport: 720, content: 4000 }));
    const shell = await renderPresentingShell({ seed: view(liveState("text")) });
    click("Zoom in");
    click("Scroll down");
    click("Scroll down");
    const before = structuredClone(snap(shell.mem).live);
    const shownBefore = await audience(shell.mem);
    fireEvent.click(barBlack()!);
    expect(snap(shell.mem).live).toEqual(before);
    fireEvent.click(barBlack()!);
    expect(snap(shell.mem).audience).toBe("live");
    expect(snap(shell.mem).live).toEqual(before);
    expect((await audience(shell.mem)).html).toBe(shownBefore.html);
  });

  test("US-031-AC1: Black restores the same PDF page; reducer keeps live data across black", () => {
    const s = liveState("pdf");
    (s.live!.payload as { page: number }).page = 2;
    const black = presentingReducer(s, { type: "black" });
    expect(black).toEqual({ ...s, audience: "black" });
    expect(presentingReducer(black, { type: "black" })).toEqual(s);
  });

  test("US-031-AC2: Stop sets idle, clears live content, hides the control bar and shows the idle screen", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("image")), edit: (c) => (c.idle.screen = "btb") });
    expect(document.querySelector("[data-control-bar]")).not.toBeNull();
    fireEvent.click(within(document.querySelector<HTMLElement>("[data-control-bar]")!).getByRole("button", { name: "Stop" }));
    expect(snap(shell.mem)).toMatchObject({ audience: "idle", live: null });
    expect(document.querySelector("[data-control-bar]")).toBeNull();
    const a = await audience(shell.mem);
    expect(a.screen).toBe("idle");
    expect(a.html).toContain("audience-plate");
    expect(a.html).toContain("btb");
  });

  test("US-031-AC2: Stop from black also ends presenting", () => {
    expect(presentingReducer(liveState("slides", "black"), { type: "stop" })).toEqual({ audience: "idle", live: null, keyboard: "on" });
  });

  test("US-031-AC3: Black on the rail and on the bar are the same control and show the same state", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("slides")) });
    const pressed = () => [rail("black").getAttribute("aria-pressed"), barBlack()!.getAttribute("aria-pressed")];
    expect(rail("black").hasAttribute("data-black-control")).toBe(true);
    expect(pressed()).toEqual(["false", "false"]);
    fireEvent.click(rail("black"));
    expect(snap(shell.mem).audience).toBe("black");
    expect(pressed()).toEqual(["true", "true"]);
    fireEvent.click(barBlack()!);
    expect(snap(shell.mem).audience).toBe("live");
    expect(pressed()).toEqual(["false", "false"]);
    fireEvent.click(barBlack()!);
    fireEvent.click(rail("black"));
    expect(pressed()).toEqual(["false", "false"]);
  });

  for (const audienceMode of ["live", "black"] as const) {
    test(`US-031-AC4: while ${audienceMode} the rail button reads Stop and acts as Stop`, async () => {
      const shell = await renderPresentingShell({ seed: view(liveState("pdf", audienceMode)) });
      expect(rail("present").textContent).toBe("Stop");
      fireEvent.click(rail("present"));
      expect(snap(shell.mem)).toMatchObject({ audience: "idle", live: null });
      expect(rail("present").textContent).toBe("Present");
    });
  }

  test("US-031-AC4: while idle the rail button reads Present and sends the current view", async () => {
    const shell = await renderPresentingShell();
    click("REVAMP");
    click("CLASS");
    click("Doa after class");
    expect(rail("present").textContent).toBe("Present");
    expect(rail("present").disabled).toBe(false);
    fireEvent.click(rail("present"));
    expect(snap(shell.mem).live).toEqual({ ...FIXTURES.slides, title: "Doa after class" });
    expect(rail("present").textContent).toBe("Stop");
  });

  test("US-031-AC4: while idle the rail Present button is disabled on views with no Send to screen", async () => {
    const shell = await renderPresentingShell();
    const views: [string, () => void][] = [
      ["home", () => undefined],
      ["hub", () => click("REVAMP")],
      ["list", () => click("READ")],
      ["settings", () => click("Settings")],
      ["hub btb", () => { click("Home"); click("BTB"); }],
    ];
    const count = publishes(shell.mem);
    for (const [name, go] of views) {
      go();
      expect(document.querySelector("[data-send-to-screen]"), name).toBeNull();
      expect(rail("present").disabled, name).toBe(true);
      fireEvent.click(rail("present"));
    }
    expect(publishes(shell.mem)).toBe(count);
    expect(snap(shell.mem).audience).toBe("idle");
  });

  test("US-031-AC5: Black while idle is disabled and does nothing", async () => {
    const shell = await renderPresentingShell();
    expect(rail("black").disabled).toBe(true);
    fireEvent.click(rail("black"));
    expect(snap(shell.mem)).toMatchObject(IDLE);
    expect(presentingReducer(INITIAL_PRESENTING, { type: "black" })).toBe(INITIAL_PRESENTING);
    expect(presentingReducer(INITIAL_PRESENTING, { type: "stop" })).toBe(INITIAL_PRESENTING);
  });
});

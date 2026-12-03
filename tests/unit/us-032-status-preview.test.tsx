// @vitest-environment jsdom
import { afterEach, describe, expect, test } from "vitest";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { AudienceRenderer } from "../../src/audience/render/AudienceRenderer";
import { PROGRAMME_LOGOS } from "../../src/nav/logos";
import { setSecondDisplay } from "../../src/presenting/screen";
import type { AudienceView } from "../../src/presenting/types";
import { click } from "./helpers/render-shell";
import { FIXTURES, IDLE, liveState, view } from "./helpers/presenting";
import { renderPresentingShell, resetFixtures } from "./helpers/presenting-shell";

afterEach(() => {
  resetFixtures();
  setSecondDisplay(true);
});

const status = () => document.querySelector<HTMLElement>("[data-status]")!;
const dot = () => document.querySelector<HTMLElement>("[data-status-dot]")!;
const preview = () => document.querySelector<HTMLElement>("[data-preview]")!;
const previewScreen = () => preview().querySelector<HTMLElement>("[data-audience-screen]")!;
const snap = (mem: { snapshot(): unknown }) => mem.snapshot() as AudienceView;

/** Element tree as text with attributes sorted (React may set attributes in a different order). */
function canon(node: Node): string {
  if (node.nodeType === 3) return JSON.stringify(node.nodeValue);
  const el = node as Element;
  const attrs = Array.from(el.attributes, (a) => `${a.name}=${JSON.stringify(a.value)}`).sort().join(" ");
  return `<${el.localName} ${attrs}>${Array.from(el.childNodes, canon).join("")}</${el.localName}>`;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe("US-032 status and audience preview", () => {
  test("US-032-AC1: idle with a screen reads Display ready with a grey dot", async () => {
    await renderPresentingShell();
    expect(status().textContent).toBe("Display ready");
    expect(dot().getAttribute("data-status-dot")).toBe("idle");
    expect(dot().className).not.toContain("status__dot--red");
  });

  test("US-032-AC1: live reads Live with the red dot; black reads Audience: black without it", async () => {
    await renderPresentingShell({ seed: view(liveState("slides")) });
    expect(status().textContent).toBe("Live");
    expect(dot().className).toContain("status__dot--red");
    fireEvent.click(document.querySelector("[data-control-bar] [data-black-control]")!);
    expect(status().textContent).toBe("Audience: black");
    expect(dot().className).not.toContain("status__dot--red");
    fireEvent.click(document.querySelector("[data-control-bar] [data-black-control]")!);
    expect(status().textContent).toBe("Live");
    expect(dot().className).toContain("status__dot--red");
  });

  test("US-032-AC1: with no screen to send to it reads No display, and follows the display coming back", async () => {
    await renderPresentingShell({ edit: (c) => (c.display.fallbackWindow = false) });
    act(() => setSecondDisplay(false));
    expect(status().textContent).toBe("No display");
    expect(dot().className).not.toContain("status__dot--red");
    act(() => setSecondDisplay(true));
    expect(status().textContent).toBe("Display ready");
  });

  test("US-032-AC1: the dot is red only when live and not black, across every state", async () => {
    const seen: [string, boolean][] = [];
    for (const v of [view(IDLE), view(liveState("text")), view(liveState("text", "black"))]) {
      const shell = await renderPresentingShell({ seed: v });
      seen.push([status().textContent!, dot().className.includes("status__dot--red")]);
      shell.unmount();
    }
    expect(seen).toEqual([["Display ready", false], ["Live", true], ["Audience: black", false]]);
  });

  test("US-032-AC2: the preview is 16:9 and renders the audience state", async () => {
    await renderPresentingShell({ seed: view(liveState("pdf")) });
    const w = parseFloat(preview().style.width);
    const h = parseFloat(preview().style.height);
    expect(w / h).toBeCloseTo(16 / 9, 1);
    expect(previewScreen().getAttribute("data-audience-screen")).toBe("live");
    expect(previewScreen().querySelector("img")?.getAttribute("src")).toBe(FIXTURES.pdf.payload.pages[0]);
  });

  test("US-032-AC2: the preview updates within 500 ms of every state change", async () => {
    await renderPresentingShell({ seed: view(liveState("slides")) });
    const steps: [() => void, (el: HTMLElement) => boolean][] = [
      [() => click("Next"), (el) => el.querySelector("img")?.getAttribute("src") === FIXTURES.slides.payload.images[1]],
      [() => fireEvent.click(document.querySelector("[data-control-bar] [data-black-control]")!), (el) => el.getAttribute("data-audience-screen") === "black"],
      [() => fireEvent.click(document.querySelector("[data-control-bar] [data-black-control]")!), (el) => el.getAttribute("data-audience-screen") === "live"],
      [() => fireEvent.click(document.querySelector('[data-rail="present"]')!), (el) => el.getAttribute("data-audience-screen") === "idle"],
    ];
    for (const [act, done] of steps) {
      const t0 = performance.now();
      act();
      await waitFor(() => expect(done(previewScreen())).toBe(true), { timeout: 500 });
      expect(performance.now() - t0).toBeLessThan(500);
    }
  });

  for (const logo of ["revamp", "relite", "btb"] as const) {
    test(`US-032-AC3: while idle the preview shows the idle screen (${logo})`, async () => {
      await renderPresentingShell({ edit: (c) => (c.idle.screen = logo) });
      expect(previewScreen().getAttribute("data-audience-screen")).toBe("idle");
      expect(preview().querySelector("[data-audience-plate] img")?.getAttribute("src")).toBe(PROGRAMME_LOGOS[logo]);
    });
  }

  test("US-032-AC3: while black the preview is solid black", async () => {
    await renderPresentingShell({ seed: view(liveState("image", "black")) });
    expect(previewScreen().getAttribute("data-audience-screen")).toBe("black");
    expect(previewScreen().children).toHaveLength(0);
    expect(previewScreen().className).toContain("audience-screen");
  });

  test("US-032-AC4: the preview is rendered from presenting state: it equals the audience renderer's output for the published state", async () => {
    const shell = await renderPresentingShell({ seed: view(liveState("text")) });
    click("Zoom in");
    const published = snap(shell.mem);
    const reference = render(<AudienceRenderer view={published} width={1280} height={720} />);
    expect(canon(previewScreen())).toBe(canon(reference.container.firstElementChild!));
    expect(canon(previewScreen())).toContain("font-size: 28.8px");
    reference.unmount();
  });

  test("US-032-AC4: no preview or status source captures a window or the screen", () => {
    const sources = files("src/host/preview");
    expect(sources.length).toBeGreaterThan(0);
    for (const f of sources) {
      const s = readFileSync(f, "utf8");
      expect(/getDisplayMedia|captureStream|html2canvas|toDataURL|drawImage|screenshot|captureWindow|xcap/i.test(s), f).toBe(false);
      expect(/from "\.\.\/\.\.\/platform|useHostBridge/.test(s), `${f} must not use the bridge`).toBe(false);
    }
  });
});

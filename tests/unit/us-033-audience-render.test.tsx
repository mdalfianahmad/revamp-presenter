// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { AudienceRenderer } from "../../src/audience/render/AudienceRenderer";
import { AudienceApp } from "../../src/audience/main";
import { createMemoryBridge } from "../../src/platform/memory";
import { PROGRAMME_LOGOS } from "../../src/nav/logos";
import { ARABIC_AS_STORED, FIXTURES, IDLE, liveState, view } from "./helpers/presenting";
import type { AudienceView } from "../../src/presenting/types";

const H = 720;
const W = 1280;
const draw = (v: AudienceView | null) => render(<AudienceRenderer view={v} width={W} height={H} />);
const root = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-audience-screen]")!;

describe("US-033 audience rendering", () => {
  test("US-033-AC1: slides render the current slide as one image and nothing else", () => {
    const state = liveState("slides");
    (state.live!.payload as { index: number }).index = 1;
    const { container } = draw(view(state));
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute("src")).toBe(FIXTURES.slides.payload.images[1]);
    expect(root(container).textContent).toBe("");
    expect(root(container).querySelectorAll("*")).toHaveLength(1);
  });

  test("US-033-AC1: pdf renders the current page (1-based) as one image and nothing else", () => {
    const state = liveState("pdf");
    (state.live!.payload as { page: number }).page = 3;
    const { container } = draw(view(state));
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute("src")).toBe(FIXTURES.pdf.payload.pages[2]);
    expect(root(container).textContent).toBe("");
    expect(root(container).querySelectorAll("*")).toHaveLength(1);
  });

  test("US-033-AC1: image renders the one PNG and nothing else, kept to its aspect ratio", () => {
    const { container } = draw(view(liveState("image")));
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(1);
    expect(imgs[0].getAttribute("src")).toBe(FIXTURES.image.payload.png);
    expect(imgs[0].className).toContain("audience-media");
    expect(root(container).textContent).toBe("");
  });

  test("US-033-AC2: text renders the content in a centred column; base size is height / 45 times the zoom", () => {
    const { container } = draw(view(liveState("text")));
    const column = container.querySelector<HTMLElement>("[data-audience-text-column]")!;
    expect(column).not.toBeNull();
    expect(column.style.fontSize).toMatch(/px$/);
    expect(parseFloat(column.style.fontSize)).toBeCloseTo((H / 45) * 1.6, 6);
    expect(column.style.width).toBe(`${(W * 1080) / 1280}px`);
    expect(column.style.marginLeft).toBe("auto");
    expect(column.style.marginRight).toBe("auto");
    expect(column.querySelector("h2")?.textContent).toBe("Doa");
  });

  test("US-033-AC2: the base size follows the audience height and the zoom", () => {
    const state = liveState("text");
    (state.live!.payload as { zoom: number }).zoom = 260;
    const { container } = render(<AudienceRenderer view={view(state)} width={1920} height={1080} />);
    const column = container.querySelector<HTMLElement>("[data-audience-text-column]")!;
    expect(parseFloat(column.style.fontSize)).toBeCloseTo((1080 / 45) * 2.6, 6);
  });

  test("US-033-AC2: text strings are shown exactly as stored (double and trailing spaces kept)", () => {
    const { container } = draw(view(liveState("text")));
    const p = container.querySelector('[data-audience-text-column] p[dir="rtl"]');
    expect(p?.textContent).toBe(ARABIC_AS_STORED);
    expect(p?.getAttribute("lang")).toBe("ar");
  });

  test("US-033-AC2: markup outside the text allowlist is not rendered (no script, no handlers, no links)", () => {
    const state = liveState("text");
    (state.live!.payload as { html: string }).html =
      '<p onclick="x()" style="color:red" title="tip">Safe</p><script>window.__bad = 1</script><img src="x" onerror="x()"><a href="https://evil.test">link</a><iframe src="https://evil.test"></iframe>';
    const { container } = draw(view(state));
    const column = container.querySelector("[data-audience-text-column]")!;
    expect(column.querySelector("script, img, a, iframe, [onclick], [style], [title]")).toBeNull();
    expect(column.textContent).toBe("Safelink");
  });

  test("US-033-AC4: idle screen none is solid black with nothing on it", () => {
    const { container } = draw(view(IDLE, "none"));
    expect(root(container).getAttribute("data-audience-screen")).toBe("idle");
    expect(root(container).querySelectorAll("*")).toHaveLength(0);
  });

  for (const logo of ["revamp", "relite", "btb"] as const) {
    test(`US-033-AC4: idle screen ${logo} shows that logo file centred on the cream plate`, () => {
      const { container } = draw(view(IDLE, logo));
      const plate = container.querySelector<HTMLElement>("[data-audience-plate]")!;
      expect(plate).not.toBeNull();
      expect(plate.className).toContain("audience-plate");
      const img = plate.querySelector("img")!;
      expect(img.getAttribute("src")).toBe(PROGRAMME_LOGOS[logo]);
      expect(container.querySelectorAll("img")).toHaveLength(1);
    });
  }

  test("US-033-AC4: with no state published yet the idle screen uses the config default (revamp)", () => {
    const { container } = draw(null);
    expect(container.querySelector("[data-audience-plate] img")?.getAttribute("src")).toBe(PROGRAMME_LOGOS.revamp);
  });

  test("US-033-AC5: no state renders a tooltip, a focusable element or a scrollable area", () => {
    const states: AudienceView[] = [
      view(IDLE),
      view(IDLE, "none"),
      ...(["slides", "pdf", "text", "quran", "image"] as const).flatMap((k) => [view(liveState(k)), view(liveState(k, "black"))]),
    ];
    for (const v of states) {
      const { container, unmount } = draw(v);
      expect(container.querySelectorAll("[title], [tabindex], a, button, input, textarea, select, [contenteditable]")).toHaveLength(0);
      for (const el of container.querySelectorAll<HTMLElement>("*")) {
        expect(el.style.overflow === "" || el.style.overflow === "hidden").toBe(true);
      }
      unmount();
    }
  });

  test("US-033-AC6: every state is drawn on the black audience surface (black shows nothing at all)", () => {
    const { container } = draw(view(liveState("slides", "black")));
    expect(root(container).getAttribute("data-audience-screen")).toBe("black");
    expect(root(container).className).toContain("audience-screen");
    expect(root(container).querySelectorAll("*")).toHaveLength(0);
  });

  test("US-033-AC1: a malformed live state never renders host data; it falls back to the idle screen", () => {
    const bad = { audience: "live", live: { kind: "menu", payload: { children: ["READ"] }, title: "REVAMP" }, keyboard: "on", idleScreen: "none" };
    const { container } = draw(bad as unknown as AudienceView);
    expect(root(container).getAttribute("data-audience-screen")).toBe("idle");
    expect(container.textContent).toBe("");
  });
});

describe("US-001-AC4: the audience page shows live content on load", () => {
  test("US-001-AC4: created while live, it renders the live content after exactly one state request", async () => {
    const mem = createMemoryBridge(view(liveState("slides")));
    const spy = vi.fn(mem.audience.requestPresenting);
    const { container } = render(<AudienceApp bridge={{ ...mem.audience, requestPresenting: spy }} />);
    await waitFor(() => expect(container.querySelector('[data-audience-screen="live"] img')).not.toBeNull());
    expect(container.querySelector("img")?.getAttribute("src")).toBe(FIXTURES.slides.payload.images[0]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(mem.mutations).toEqual([]);
  });

  test("US-001-AC4: reloaded while black, it renders black (not the idle logo) after one state request", async () => {
    const mem = createMemoryBridge(view(liveState("text", "black")));
    const spy = vi.fn(mem.audience.requestPresenting);
    const { container } = render(<AudienceApp bridge={{ ...mem.audience, requestPresenting: spy }} />);
    await waitFor(() => expect(container.querySelector('[data-audience-screen="black"]')).not.toBeNull());
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("US-001-AC4: after loading it follows newly published states", async () => {
    const mem = createMemoryBridge(view(IDLE));
    const { container } = render(<AudienceApp bridge={mem.audience} />);
    await waitFor(() => expect(container.querySelector('[data-audience-screen="idle"]')).not.toBeNull());
    await act(async () => mem.host.publishPresenting(view(liveState("image"))));
    expect(container.querySelector('[data-audience-screen="live"] img')?.getAttribute("src")).toBe(FIXTURES.image.payload.png);
  });
});

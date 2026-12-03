// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { createMemoryBridge } from "../../src/platform/memory";
import { AudienceApp } from "../../src/audience/main";

const HOST_UI = 'button, input, textarea, select, [role="button"], [role="textbox"], nav, header, [data-host-ui]';
const LIVE = { audience: "live", live: { kind: "image", payload: {}, title: "T" }, keyboard: "on" };

describe("audience shell", () => {
  test("US-001-AC2: with no presenting state it renders the idle screen and no host UI element", () => {
    const mem = createMemoryBridge();
    const { container } = render(<AudienceApp bridge={mem.audience} />);
    expect(container.querySelector('[data-audience-screen="idle"]')).not.toBeNull();
    expect(container.querySelector('[data-audience-screen="idle"] img')).not.toBeNull();
    expect(container.querySelectorAll(HOST_UI)).toHaveLength(0);
  });

  for (const [name, seed] of [["no state", null], ["live state", LIVE]] as const) {
    test(`US-001-AC3: clicks and key presses dispatched at the audience page leave presenting state unchanged (${name})`, () => {
      const mem = createMemoryBridge(seed);
      const before = structuredClone(mem.snapshot());
      const { container } = render(<AudienceApp bridge={mem.audience} />);
      const targets: (Window | Document | Element)[] = [window, document, document.body, ...container.querySelectorAll("*")];
      for (const t of targets) {
        fireEvent.pointerDown(t); fireEvent.mouseDown(t); fireEvent.click(t); fireEvent.dblClick(t);
        fireEvent.contextMenu(t); fireEvent.wheel(t, { deltaY: 400 });
        for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", " ", "Enter", "Escape", "b", "PageDown", "+", "-"]) {
          fireEvent.keyDown(t, { key }); fireEvent.keyUp(t, { key });
        }
      }
      expect(mem.snapshot()).toEqual(before);
      expect(mem.mutations).toEqual([]);
    });
  }

  test("US-001-AC3: the bridge handed to the audience page has no state-changing method", () => {
    const mem = createMemoryBridge(LIVE);
    const audience = mem.audience as unknown as Record<string, unknown>;
    expect(audience.publishPresenting).toBeUndefined();
    expect(Object.isFrozen(audience)).toBe(true);
    expect(() => { audience.publishPresenting = () => undefined; }).toThrow();
  });
});

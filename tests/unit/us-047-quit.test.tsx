// @vitest-environment jsdom
// US-047 in the shipped host shell on the in-memory bridge, which closes the host window as the
// native side does (src-tauri/src/lifecycle.rs; the real windows are tested in
// src-tauri/tests/us_047_quit.rs).
import { act, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { QUIT_STRINGS } from "../../src/updates/strings";
import { liveState, view } from "./helpers/presenting";
import { renderUpdatesShell, settle } from "./helpers/updates-shell";

const question = () => document.querySelector("[data-quit-confirm] [role=alertdialog]");
const answer = (name: string) =>
  fireEvent.click(Array.from(document.querySelectorAll("[data-quit-confirm] button")).find((b) => b.textContent === name)!);

describe("US-047 quit", () => {
  test("US-047-AC1: closing the host window while idle quits, with the audience window, and asks nothing", async () => {
    const r = await renderUpdatesShell();
    await settle();
    expect(r.mem.audienceWindows()).toHaveLength(1);
    let outcome = "";
    act(() => {
      outcome = r.mem.requestHostClose();
    });
    await settle();
    expect(outcome).toBe("quit");
    expect(r.mem.appQuits()).toBe(1);
    expect(r.mem.audienceWindows()).toEqual([]);
    expect(question()).toBeNull();
  });

  test("US-047-AC2: while live or black, closing asks 'A presentation is live. Quit anyway?'; Cancel keeps everything as it was", async () => {
    for (const audience of ["live", "black"] as const) {
      const r = await renderUpdatesShell({ seed: view(liveState("slides", audience)) });
      await settle();
      const before = { state: r.mem.snapshot(), mutations: r.mem.mutations.length, windows: r.mem.audienceWindows(), view: document.querySelector("[data-view]")?.outerHTML };
      act(() => {
        expect(r.mem.requestHostClose()).toBe("asked");
      });
      await waitFor(() => expect(question()?.textContent).toContain("A presentation is live. Quit anyway?"));
      expect(QUIT_STRINGS.question).toBe("A presentation is live. Quit anyway?");
      expect(r.mem.appQuits()).toBe(0);
      answer(QUIT_STRINGS.cancel);
      await settle();
      expect(question()).toBeNull();
      expect(r.mem.snapshot(), audience).toEqual(before.state);
      expect(r.mem.mutations.length, audience).toBe(before.mutations);
      expect(r.mem.audienceWindows()).toEqual(before.windows);
      expect(document.querySelector("[data-view]")?.outerHTML).toBe(before.view);
      expect(r.mem.appQuits()).toBe(0);
      r.unmount();
    }
  });

  test("US-047-AC2: Quit in the question quits the app", async () => {
    const r = await renderUpdatesShell({ seed: view(liveState("slides", "live")) });
    await settle();
    act(() => {
      r.mem.requestHostClose();
    });
    await waitFor(() => expect(question()).not.toBeNull());
    answer(QUIT_STRINGS.quit);
    await waitFor(() => expect(r.mem.appQuits()).toBe(1));
    expect(r.mem.audienceWindows()).toEqual([]);
  });
});

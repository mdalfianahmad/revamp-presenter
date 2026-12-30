// @vitest-environment jsdom
// Session 17, Alfian's request of 4 December 2026: a "Resources" rail entry below Sunnah. Session 19
// (Alfian's request of 5 December 2026) replaced the embedded revamp.sg page it opened with a native
// list (tests/unit/s19-resources-list.test.tsx); the tests of the embedded Resources page were removed
// with it (ruling F, named in the PR). What stays here: the rail entry itself, and the Sunnah view's
// own code on the shared embed mechanism.
import { describe, expect, test } from "vitest";
import { act, CHALLENGE, fireEvent, openSunnah, renderSunnahShell, SEED_SUNNAH, waitFor, waitSunnah } from "./helpers/sunnah-shell";

const PAGES = { [SEED_SUNNAH]: CHALLENGE };
const T0 = "2026-12-03T10:00:00.000Z";

const entry = (id: string) => document.querySelector(`[data-rail-entry="${id}"]`) as HTMLButtonElement | null;
const shell = (o: Parameters<typeof renderSunnahShell>[0] = {}) => renderSunnahShell({ pages: PAGES, ...o });

describe("No PRD criterion: Alfian's request, 4 December 2026 — Resources view", () => {
  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the rail lists ... Sunnah, Resources, Qasidah, Mawlid, PDFs, then Settings, with labels from config", async () => {
    await shell();
    const order = Array.from(document.querySelectorAll("nav.rail [data-rail], nav.rail [data-rail-entry]")).map((e) => e.getAttribute("data-rail") ?? e.getAttribute("data-rail-entry"));
    expect(order.slice(-6)).toEqual(["sunnah", "resources", "qasidah", "mawlid", "pdfs", "settings"]);
    expect(entry("resources")!.textContent).toBe("Resources");
    expect(entry("qasidah")!.textContent).toBe("Qasidah");
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: rail labels and order change with config, no rebuild", async () => {
    const { store } = await shell({ edit: (c) => (c.rail.entries = [{ view: "qasidah", label: "Fixture Q" }, { view: "resources", label: "Fixture R" }]) });
    const order = () => Array.from(document.querySelectorAll("nav.rail [data-rail-entry]")).map((e) => e.textContent);
    expect(order()).toEqual(["Fixture Q", "Fixture R"]);
    await act(async () => {
      await store().update((d) => {
        d.rail.entries[1].label = "Fixture R2";
      });
    });
    await waitFor(() => expect(order()).toEqual(["Fixture Q", "Fixture R2"]));
    fireEvent.click(entry("resources")!);
    // Session 19: the Resources view is the native list (was: wait for the embedded page to be ready).
    await waitFor(() => expect(document.querySelector('.outlet [data-view="resources"]')).not.toBeNull());
    expect(Array.from(document.querySelectorAll("[data-crumb]")).map((c) => c.textContent)).toContain("Fixture R2");
  });

  test("No PRD criterion: Alfian's request, 4 December 2026 — Resources view: the Sunnah view still logs SUNNAH-NAV, not the Resources code", async () => {
    const { mem } = await shell();
    openSunnah();
    await waitSunnah("ready");
    act(() => void mem.sunnahNavigate("https://www.revamp.sg/resources"));
    await waitFor(() => expect(mem.logLines()).toEqual([`${T0} SUNNAH-NAV url=https://www.revamp.sg/resources`]));
  });
});

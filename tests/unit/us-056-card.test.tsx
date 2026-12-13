// @vitest-environment jsdom
// Session 28: US-056-AC3 (the name field) and US-056-AC4 (the name address first and marked; with
// REMOTE-NAME the number addresses only and the sentence), on the shipped host shell.
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, waitFor } from "@testing-library/react";
import { addresses, applies, blur, card, enter, field, inlineError, message, openTabletsCard, renderTabletsShell, savedConfig, saves, toggle, typeInto } from "./helpers/tablets-shell";
import { openAndSend, published } from "./helpers/displays-shell";

const NAME_INVALID = "Use lowercase letters, numbers and hyphens";
const NAME_FAILED = "The name address is not available here. Use a number address. Code REMOTE-NAME.";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("US-056-AC3: the name field accepts 1 to 32 lowercase letters, digits or hyphens, not at either end, and saves on Enter or leaving the field", () => {
  const bad = ["", "My Laptop", "-a", "a-", "-", "a".repeat(33), "Revamp", "hall_a", "hall a", "hall.local", " revamp", "revamp ", "ré", "مسجد", "hall​"];
  for (const draft of bad) {
    test(`US-056-AC3: ${JSON.stringify(draft)} shows the inline message; the saved name is unchanged and nothing is sent or announced`, async () => {
      const { mem } = await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 8317, name: "hall-a" }) });
      await openTabletsCard();
      await waitFor(() => expect(mem.remoteRunning()).toBe(true));
      const [s, a, ann] = [saves(mem), applies(mem), mem.remoteAnnouncements()];
      await typeInto("remote-name", draft);
      await enter("remote-name");
      expect(inlineError("remote-name")).toBe(NAME_INVALID);
      await blur("remote-name");
      expect(inlineError("remote-name")).toBe(NAME_INVALID);
      expect(savedConfig(mem).remote.name).toBe("hall-a");
      expect(saves(mem)).toBe(s);
      expect(applies(mem)).toBe(a);
      expect(mem.remoteAnnouncements()).toEqual(ann);
      // The draft is shown exactly as typed.
      expect(field("remote-name").value).toBe(draft);
    });
  }

  for (const good of ["a", "a".repeat(32), "hall-2", "0", "masjid-al-falah-1"]) {
    test(`US-056-AC3: ${JSON.stringify(good)} is accepted and saved on Enter`, async () => {
      const { mem } = await renderTabletsShell();
      await openTabletsCard();
      await typeInto("remote-name", good);
      await enter("remote-name");
      expect(inlineError("remote-name")).toBeNull();
      expect(savedConfig(mem).remote.name).toBe(good);
    });
  }

  test("US-056-AC3: typing h, ha, hal, hall saves nothing until the field is left, then saves hall once and re-announces a running server", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote.enabled = true) });
    await openTabletsCard();
    await waitFor(() => expect(mem.remoteRunning()).toBe(true));
    const s = saves(mem);
    await typeInto("remote-name", "hall");
    expect(saves(mem)).toBe(s);
    expect(mem.remoteAnnouncements()).toEqual(["announce revamp:8317"]);
    await blur("remote-name");
    expect(saves(mem)).toBe(s + 1);
    expect(savedConfig(mem).remote.name).toBe("hall");
    await waitFor(() => expect(mem.remoteAnnouncements()).toEqual(["announce revamp:8317", "withdraw", "announce hall:8317"]), { timeout: 2000 });
    await waitFor(() => expect(addresses()[0]).toBe("http://hall.local:8317/"), { timeout: 2000 });
  });

  test("US-056-AC3: a name change while live changes neither the presenting state nor the audience window", async () => {
    const { mem } = await renderTabletsShell({ edit: (c) => (c.remote.enabled = true) });
    await openAndSend();
    const state = structuredClone(published(mem));
    const windows = structuredClone(mem.audienceWindows());
    await openTabletsCard();
    await typeInto("remote-name", "hall-b");
    await enter("remote-name");
    await waitFor(() => expect(mem.remoteAnnouncements()).toContain("announce hall-b:8317"));
    expect(published(mem)).toEqual(state);
    expect(mem.audienceWindows()).toEqual(windows);
  });
});

describe("US-056-AC4: the name address first, marked as the one to save; with REMOTE-NAME the number addresses only and the sentence", () => {
  test("US-056-AC4: the name address is listed first and marked to save on the tablets; the number addresses follow, unmarked", async () => {
    await renderTabletsShell({ edit: (c) => (c.remote = { enabled: true, port: 8400, name: "masjid" }), remote: { addresses: ["192.168.1.10", "10.0.0.7"] } });
    await openTabletsCard();
    await waitFor(() => expect(addresses()).toEqual(["http://masjid.local:8400/", "http://192.168.1.10:8400/", "http://10.0.0.7:8400/"]));
    const rows = Array.from(card().querySelectorAll("[data-address]"));
    expect(rows.map((r) => r.querySelector("[data-address-save]")?.textContent ?? null)).toEqual(["Save this one on the tablets", null, null]);
    expect(message()).toBeNull();
  });

  test("US-056-AC4: when the name cannot be announced: number addresses only, no save mark, and the REMOTE-NAME sentence; the server still runs", async () => {
    const { mem } = await renderTabletsShell({ remote: { nameFails: true, addresses: ["192.168.1.10", "10.0.0.7"] } });
    await openTabletsCard();
    await toggle();
    expect(mem.remoteRunning()).toBe(true);
    expect(addresses()).toEqual(["http://192.168.1.10:8317/", "http://10.0.0.7:8317/"]);
    expect(card().querySelector("[data-address-save]")).toBeNull();
    expect(message()).toBe(NAME_FAILED);
  });
});

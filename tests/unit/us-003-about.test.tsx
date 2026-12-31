// @vitest-environment jsdom
// The About card's "Open log folder" button. Opening the folder in the OS file manager is
// [manual] (docs/MANUAL-CHECKS.md); these tests cover what the host shows and logs.
import { describe, expect, test } from "vitest";
import { act, press, renderShell, screen } from "./helpers/render-shell";
import { openTabId } from "./helpers/tabs";

const LOG_OPEN = "The log folder could not be opened. Code LOG-OPEN.";

async function openAbout(options: Parameters<typeof renderShell>[0] = {}) {
  const shell = await renderShell(options);
  press(document.querySelector('[data-rail="settings"]'));
  openTabId("about");
  const card = document.querySelector('[data-settings-card="about"]');
  expect(card, "About card is on the Settings screen").not.toBeNull();
  expect(screen.queryByRole("button", { name: "Open log folder" }), "Open log folder button").not.toBeNull();
  return shell;
}

describe("US-003 About card, Open log folder", () => {
  test("US-003-AC2: Open log folder asks the bridge once and, when it works, shows no error and logs nothing", async () => {
    const shell = await openAbout();
    const linesBefore = shell.mem.logLines().length;
    press(screen.getByRole("button", { name: "Open log folder" }));
    await act(async () => undefined);
    expect(shell.mem.logFolderOpens()).toBe(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(shell.mem.logLines()).toHaveLength(linesBefore);
  });

  test("US-003-AC2: when the folder cannot be opened, the card shows the LOG-OPEN message and writes one log line with the OS error", async () => {
    const shell = await openAbout({ override: () => ({ openLogFolder: () => Promise.reject(new Error("LOG-OPEN: No such file or directory (os error 2)")) }) });
    const linesBefore = shell.mem.logLines().length;
    press(screen.getByRole("button", { name: "Open log folder" }));
    await act(async () => undefined);
    expect(screen.getByRole("alert").textContent).toBe(LOG_OPEN);
    expect(shell.mem.logLines().slice(linesBefore)).toEqual(["2026-12-03T10:00:00.000Z LOG-OPEN cause=LOG-OPEN os=2 bytes=48"]);
  });
});

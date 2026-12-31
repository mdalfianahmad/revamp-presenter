// @vitest-environment jsdom
// US-046 in the shipped host shell on the in-memory bridge: "Install and restart", its progress
// and failures. Running version and feeds are fixtures (US-045-AC9).
import { fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { userMessage } from "../../src/log/errors";
import { UPDATE_STRINGS } from "../../src/updates/strings";
import { liveState, view } from "./helpers/presenting";
import { banner, bannerButton, feedFile, renderUpdatesShell, settle } from "./helpers/updates-shell";
import { openTabId } from "./helpers/tabs";

const NEWER = { text: feedFile("1.4.1") };
const installButton = () => bannerButton(UPDATE_STRINGS.install) as HTMLButtonElement | null;
const about = async () => {
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("about");
  await waitFor(() => expect(document.querySelector("[data-app-version]")).not.toBeNull());
  return document.querySelector("[data-app-version]")!.textContent;
};

describe("US-046 install an update", () => {
  test("US-046-AC1: while live or black, Install and restart is disabled with the text 'Stop presenting to update'", async () => {
    for (const audience of ["live", "black"] as const) {
      const r = await renderUpdatesShell({ seed: view(liveState("slides", audience)), update: { feed: NEWER } });
      await waitFor(() => expect(banner()).not.toBeNull());
      expect(installButton()!.disabled, audience).toBe(true);
      expect(banner()!.querySelector("[data-update-hint]")?.textContent).toBe("Stop presenting to update");
      fireEvent.click(installButton()!);
      await settle();
      expect(r.mem.updateInstalls(), audience).toEqual([]);
      expect(banner()!.querySelector("[data-update-progress]")).toBeNull();
      r.unmount();
    }
  });

  test("US-046-AC1: when idle the button is enabled, has no hint, and installs", async () => {
    const r = await renderUpdatesShell({ update: { feed: NEWER } });
    await waitFor(() => expect(banner()).not.toBeNull());
    expect(installButton()!.disabled).toBe(false);
    expect(banner()!.querySelector("[data-update-hint]")).toBeNull();
    fireEvent.click(installButton()!);
    await waitFor(() => expect(r.mem.updateInstalls()).toEqual(["1.4.1"]));
  });

  test("US-046-AC1: Stop enables the button again, Present disables it", async () => {
    const r = await renderUpdatesShell({ seed: view(liveState("slides", "live")), update: { feed: NEWER } });
    await waitFor(() => expect(banner()).not.toBeNull());
    expect(installButton()!.disabled).toBe(true);
    fireEvent.click(document.querySelector('button[data-rail="present"]')!);
    await waitFor(() => expect(installButton()!.disabled).toBe(false));
    expect((r.mem.snapshot() as { audience: string }).audience).toBe("idle");
  });

  test("US-046-AC2: the download shows progress; a failed download leaves the installed version working and shows UPDATE-DOWNLOAD", async () => {
    const r = await renderUpdatesShell({ update: { feed: NEWER, install: { chunks: [20, 25], total: 100, hold: true, error: "UPDATE-DOWNLOAD: connection reset" } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(installButton()!);
    await waitFor(() => expect(banner()!.querySelector("[data-update-progress]")?.textContent).toBe("Downloading the update: 45%"));
    expect(banner()!.querySelector("progress")?.getAttribute("value")).toBe("45");
    expect(installButton()!.disabled).toBe(true);
    r.mem.releaseInstall();
    await waitFor(() => expect(banner()!.querySelector("[data-update-error]")?.textContent).toBe("Update could not be downloaded. Code UPDATE-DOWNLOAD."));
    expect(userMessage("UPDATE-DOWNLOAD")).toBe("Update could not be downloaded. Code UPDATE-DOWNLOAD.");
    // The installed version is still the one running, and the app works: the button can retry.
    expect(r.mem.updateInstalls()).toEqual([]);
    expect(banner()!.querySelector("[data-update-progress]")).toBeNull();
    expect(installButton()!.disabled).toBe(false);
    expect(await about()).toBe("Version 1.4.0");
    const lines = r.mem.logLines().filter((l) => l.includes("UPDATE-"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("UPDATE-DOWNLOAD");
    expect(lines[0]).not.toContain("connection reset");
  });

  test("US-046-AC2: an interrupted download (no total sent) shows progress without a percentage, then the error", async () => {
    const r = await renderUpdatesShell({ update: { feed: NEWER, install: { chunks: [7], total: null, hold: true, error: "UPDATE-DOWNLOAD: body cut off" } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(installButton()!);
    await waitFor(() => expect(banner()!.querySelector("[data-update-progress]")?.textContent).toBe("Downloading the update"));
    r.mem.releaseInstall();
    await waitFor(() => expect(banner()!.querySelector("[data-update-error]")?.textContent).toBe(userMessage("UPDATE-DOWNLOAD")));
    expect(r.mem.updateInstalls()).toEqual([]);
  });

  test("US-046-AC3: a file whose signature does not verify is not installed; the host sees UPDATE-SIGNATURE", async () => {
    const r = await renderUpdatesShell({ update: { feed: NEWER, install: { chunks: [100], total: 100, error: "UPDATE-SIGNATURE: the signature does not match" } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(installButton()!);
    await waitFor(() => expect(banner()!.querySelector("[data-update-error]")?.textContent).toBe("Update failed its safety check. Code UPDATE-SIGNATURE."));
    expect(userMessage("UPDATE-SIGNATURE")).toBe("Update failed its safety check. Code UPDATE-SIGNATURE.");
    expect(r.mem.updateInstalls()).toEqual([]);
    expect(r.mem.logLines().filter((l) => l.includes("UPDATE-SIGNATURE"))).toHaveLength(1);
  });

  // US-046-AC7 as amended on 14 December 2026: macOS installs like Windows (tests/unit/us-046-mac-updates.test.tsx).
  // A platform whose native side says it does not install in the app (Linux builds, CI only) keeps the version-only banner.
  test("US-046-AC7: where the native side says updates do not install in the app (Linux, CI only), the banner shows 'Version X is available' with no install button", async () => {
    for (const seed of [null, view(liveState("slides", "live"))]) {
      const r = await renderUpdatesShell({ seed, update: { feed: NEWER, canInstall: false } });
      await waitFor(() => expect(banner()).not.toBeNull());
      expect(banner()!.textContent).toContain("Version 1.4.1 is available");
      expect(installButton()).toBeNull();
      expect(banner()!.querySelector("[data-update-hint]")).toBeNull();
      expect(bannerButton(UPDATE_STRINGS.later)).not.toBeNull();
      r.unmount();
    }
  });
});

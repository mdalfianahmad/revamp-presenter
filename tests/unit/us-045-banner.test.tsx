// @vitest-environment jsdom
// US-045 in the shipped host shell on the in-memory bridge: the check at start, the banner, the
// About card. Running version and feeds are fixtures (US-045-AC9).
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AudienceApp } from "../../src/audience/main";
import { render } from "@testing-library/react";
import { userMessage } from "../../src/log/errors";
import { UPDATE_STRINGS } from "../../src/updates/strings";
import { banner, bannerButton, feedFile, renderUpdatesShell, RUNNING, settle } from "./helpers/updates-shell";
import { openTabId } from "./helpers/tabs";

afterEach(() => {
  vi.useRealTimers();
});

const openAbout = async () => {
  fireEvent.click(document.querySelector('[data-rail="settings"]')!);
  openTabId("about");
  await waitFor(() => expect(document.querySelector('[data-card="about"]')).not.toBeNull());
  return document.querySelector<HTMLElement>('[data-card="about"]')!;
};
const updateLines = (lines: string[]) => lines.filter((l) => l.includes("UPDATE-"));

describe("US-045 update check when the app opens", () => {
  test("US-045-AC1: with checkOnStart true the feed is requested once, in the background, and the UI is usable before it answers", async () => {
    const r = await renderUpdatesShell({ update: { feed: { pending: true } } });
    await settle();
    expect(r.mem.updateFeedRequests()).toBe(1);
    // The check has not finished, yet Home is shown and navigation works.
    expect(document.querySelector('[data-view="home"]')).not.toBeNull();
    await openAbout();
    expect(document.querySelector('[data-view="settings"]')).not.toBeNull();
    await settle();
    expect(r.mem.updateFeedRequests()).toBe(1);
    expect(banner()).toBeNull();
  });

  test("US-045-AC1: a second render of the shell (StrictMode, remount) does not request the feed again", async () => {
    const r = await renderUpdatesShell({ update: { feed: { text: feedFile("1.4.0") } } });
    await settle();
    r.unmount();
    const { ShellApp } = await import("../../src/app/shell/ShellApp");
    const { FIXED_CLOCK } = await import("./helpers/render-shell");
    render(<ShellApp bridge={r.mem.host} clock={FIXED_CLOCK} />);
    await waitFor(() => expect(document.querySelector("[data-view]")).not.toBeNull());
    await settle();
    expect(r.mem.updateFeedRequests()).toBe(1);
  });

  test("US-045-AC2: a newer feed (1.4.1, and 1.10.0 against 1.4.0) shows the banner 'Version X is available' with Install and restart and Later", async () => {
    for (const v of ["1.4.1", "1.10.0"]) {
      const r = await renderUpdatesShell({ update: { feed: { text: feedFile(v) } } });
      await waitFor(() => expect(banner()).not.toBeNull());
      expect(banner()!.textContent).toContain(`Version ${v} is available`);
      expect(bannerButton(UPDATE_STRINGS.install)).not.toBeNull();
      expect(bannerButton(UPDATE_STRINGS.later)).not.toBeNull();
      expect(UPDATE_STRINGS.install).toBe("Install and restart");
      expect(UPDATE_STRINGS.later).toBe("Later");
      // It is in the host window, at the top of the main column.
      expect(banner()!.closest(".shell__main")).not.toBeNull();
      expect(updateLines(r.mem.logLines())).toEqual([]);
      r.unmount();
    }
  });

  test("US-045-AC3: an equal (1.4.0), lower (1.3.9) or malformed feed shows no banner", async () => {
    for (const v of ["1.4.0", "1.3.9", "malformed"]) {
      const r = await renderUpdatesShell({ update: { feed: { text: feedFile(v) } } });
      await settle(10);
      expect(r.mem.updateFeedRequests(), v).toBe(1);
      expect(banner(), v).toBeNull();
      expect(document.querySelector('[role="dialog"], [role="alertdialog"]'), v).toBeNull();
      r.unmount();
    }
  });

  test("US-045-AC4: offline, DNS or HTTP failure: no dialog or banner, one UPDATE-CHECK log line, the app works", async () => {
    for (const error of ["UPDATE-OFFLINE: failed to lookup address", "UPDATE-HTTP: status 404", "UPDATE-NOT-CONFIGURED: no public key"]) {
      const r = await renderUpdatesShell({ update: { feed: { error } } });
      await settle(10);
      expect(banner()).toBeNull();
      expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
      expect(document.querySelector('[role="alert"]')).toBeNull();
      const lines = updateLines(r.mem.logLines());
      expect(lines, error).toHaveLength(1);
      expect(lines[0]).toContain("UPDATE-CHECK");
      expect(lines[0]).toContain(error.split(":")[0]);
      expect(lines[0]).not.toContain("lookup");
      await openAbout();
      r.unmount();
    }
  });

  test("US-045-AC4: a check that takes over 10 seconds gives no banner and one UPDATE-CHECK line; a late answer changes nothing", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const r = await renderUpdatesShell({ update: { feed: { pending: true } } });
    await settle();
    await act(async () => {
      vi.advanceTimersByTime(9_999);
    });
    expect(updateLines(r.mem.logLines())).toEqual([]);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await settle();
    const lines = updateLines(r.mem.logLines());
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("UPDATE-CHECK");
    expect(lines[0]).toContain("UPDATE-TIMEOUT");
    r.mem.answerPendingFeed(feedFile("1.4.1"));
    await settle();
    expect(banner()).toBeNull();
    expect(document.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
  });

  test("US-045-AC5: the banner is never part of audience state", async () => {
    const r = await renderUpdatesShell({ update: { feed: { text: feedFile("1.4.1") } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    // Every state published to the audience, and what the audience page renders.
    const before = r.mem.mutations.filter((m) => m === "publishPresenting").length;
    for (const s of [...r.published, r.mem.snapshot()]) expect(JSON.stringify(s ?? null)).not.toMatch(/1\.4\.1|is available|Install and restart|"Later"/);
    fireEvent.click(bannerButton(UPDATE_STRINGS.later)!);
    await settle();
    // Showing and hiding the banner publishes nothing.
    expect(r.mem.mutations.filter((m) => m === "publishPresenting").length).toBe(before);
    const audience = render(<AudienceApp bridge={r.mem.audience} />);
    await settle();
    expect(audience.container.textContent ?? "").not.toMatch(/available|Install and restart|Later/);
  });

  test("US-045-AC6: Later hides the banner until the next app start", async () => {
    const r = await renderUpdatesShell({ update: { feed: { text: feedFile("1.4.1") } } });
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(bannerButton(UPDATE_STRINGS.later)!);
    await settle();
    expect(banner()).toBeNull();
    // Moving around the app does not bring it back.
    await openAbout();
    fireEvent.click(document.querySelector('[data-rail="home"]')!);
    await settle();
    expect(banner()).toBeNull();
    expect(r.mem.updateFeedRequests()).toBe(1);
    r.unmount();
    // The next start (a new window and bridge) checks again and shows it.
    await renderUpdatesShell({ update: { feed: { text: feedFile("1.4.1") } } });
    await waitFor(() => expect(banner()).not.toBeNull());
  });

  test("US-045-AC7: with checkOnStart false nothing is requested at start; Check for updates reports each outcome", async () => {
    const r = await renderUpdatesShell({ edit: (c) => (c.updates.checkOnStart = false), update: { feed: { text: feedFile("1.4.0") } } });
    await settle(10);
    expect(r.mem.updateFeedRequests()).toBe(0);
    const about = await openAbout();
    const check = Array.from(about.querySelectorAll("button")).find((b) => b.textContent === UPDATE_STRINGS.checkNow)!;
    expect(UPDATE_STRINGS.checkNow).toBe("Check for updates");
    const result = () => about.querySelector("[data-update-result]")?.textContent;

    fireEvent.click(check);
    await waitFor(() => expect(result()).toBe("You have the latest version"));
    expect(r.mem.updateFeedRequests()).toBe(1);

    r.mem.setUpdateFeed({ text: feedFile("1.10.0") });
    fireEvent.click(check);
    await waitFor(() => expect(result()).toBe("Version 1.10.0 is available"));

    r.mem.setUpdateFeed({ error: "UPDATE-OFFLINE: no route" });
    fireEvent.click(check);
    await waitFor(() => expect(result()).toBe(userMessage("UPDATE-CHECK")));
    expect(userMessage("UPDATE-CHECK")).toBe("Could not check. Code UPDATE-CHECK.");

    r.mem.setUpdateFeed({ text: feedFile("malformed") });
    fireEvent.click(check);
    await waitFor(() => expect(r.mem.updateFeedRequests()).toBe(4));
    await waitFor(() => expect(result()).toBe(userMessage("UPDATE-CHECK")));
    expect(updateLines(r.mem.logLines())).toHaveLength(2);
  });

  test("US-045-AC7: the About card's setting turns the check at start on and off (saved in config)", async () => {
    const r = await renderUpdatesShell({ update: { feed: { text: feedFile("1.4.0") } } });
    const about = await openAbout();
    const box = about.querySelector<HTMLInputElement>('input[type="checkbox"][data-field="updates-check-on-start"]')!;
    expect(box.checked).toBe(true);
    expect(box.closest("label")?.textContent).toContain(UPDATE_STRINGS.checkOnStart);
    fireEvent.click(box);
    await waitFor(() => expect(r.store().getState().config.updates.checkOnStart).toBe(false));
    await waitFor(() => expect(JSON.parse(r.mem.files()["config.json"]).updates.checkOnStart).toBe(false));
  });

  test("US-045-AC8: the About card shows the running version", async () => {
    await renderUpdatesShell({ update: { version: "3.21.7", feed: { text: feedFile("1.4.0") } } });
    const about = await openAbout();
    await waitFor(() => expect(about.querySelector("[data-app-version]")?.textContent).toBe("Version 3.21.7"));
    expect(screen.getByText("Version 3.21.7")).toBeTruthy();
    expect(RUNNING).toBe("1.4.0");
  });
});

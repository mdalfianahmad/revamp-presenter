// Session 26: tablet displays at the bridge. The memory bridge models `presenter_core::remote`
// (controller rules and status), so headless tests of later sessions use the same contract.
import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { createMemoryBridge } from "../../src/platform/memory";
import type { RemoteStatus } from "../../src/platform/bridge";
import { ERROR_SENTENCES, isErrorCode, userMessage } from "../../src/log/errors";
import { fillMessage } from "../../src/slides/strings";

const ON = { enabled: true, port: 8317, name: "revamp" };
const read = (p: string) => readFileSync(p, "utf8");

describe("US-050 tablet server at the bridge", () => {
  test("US-050-AC1: tablet displays are off until remoteApply turns them on", async () => {
    const m = createMemoryBridge();
    const status = await m.host.remoteStatus();
    expect(status).toEqual({ running: false, port: 8317, addresses: ["192.168.1.10"], clients: 0, name: null, error: null });
    expect(m.remoteRunning()).toBe(false);
    expect(m.mutations).toEqual([]);
  });

  test("US-050-AC7: a port in use answers not running with REMOTE-PORT and nothing is announced", async () => {
    const m = createMemoryBridge(null, { remote: { busyPorts: [8317] } });
    const seen: RemoteStatus[] = [];
    await m.host.onRemoteStatus((s) => seen.push(s));
    const status = await m.host.remoteApply(ON);
    expect(status).toMatchObject({ running: false, port: 8317, clients: 0, name: null, error: "REMOTE-PORT" });
    expect(m.remoteRunning()).toBe(false);
    expect(m.remoteAnnouncements()).toEqual([]);
    expect(seen[seen.length - 1]).toEqual(status);
    // Presenting works as before.
    await m.host.publishPresenting({ audience: "idle", live: null, keyboard: "on", idleScreen: "revamp" } as never);
    expect(m.snapshot()).toMatchObject({ audience: "idle" });
    // Another port starts.
    expect((await m.host.remoteApply({ ...ON, port: 8318 })).running).toBe(true);
  });

  test("US-050-AC7: every remote code the server reports is in the error catalogue, with its sentence", () => {
    const rust = read("src-tauri/core/src/remote/status.rs");
    const codes = [...rust.matchAll(/pub const REMOTE_[A-Z_]+: &str = "([A-Z-]+)";/g)].map((m) => m[1]);
    expect(codes).toEqual(["REMOTE-PORT", "REMOTE-NO-NETWORK", "REMOTE-START", "REMOTE-NAME"]);
    for (const code of codes) expect(isErrorCode(code), code).toBe(true);
    expect(fillMessage(userMessage("REMOTE-PORT"), { port: 8317 })).toBe("Tablet displays could not start: port 8317 is used by another program. Code REMOTE-PORT.");
    expect(userMessage("REMOTE-NO-NETWORK")).toBe("This laptop is not on a network. Code REMOTE-NO-NETWORK.");
    expect(userMessage("REMOTE-NAME")).toBe("The name address is not available here. Use a number address. Code REMOTE-NAME.");
    expect(ERROR_SENTENCES["REMOTE-START"]).toBe("Tablet displays could not start.");
  });

  test("US-050-AC8: the audience bridge has no remote method, and only the host capability grants the commands", () => {
    const m = createMemoryBridge();
    expect(Object.keys(m.audience).filter((k) => /remote/i.test(k))).toEqual([]);
    expect(Object.keys(m.host).filter((k) => /remote/i.test(k)).sort()).toEqual(["onRemoteStatus", "remoteApply", "remoteStatus"]);
    const tauri = read("src/platform/tauri.ts");
    const audienceFactory = tauri.slice(tauri.indexOf("export function createTauriAudienceBridge"), tauri.indexOf("export function createTauriHostBridge"));
    expect(audienceFactory).not.toMatch(/remote/i);
    const host = JSON.parse(read("src-tauri/capabilities/host.json")) as { permissions: string[] };
    const audience = JSON.parse(read("src-tauri/capabilities/audience.json")) as { permissions: string[] };
    expect(host.permissions.filter((p) => /remote/.test(p))).toEqual(["allow-remote-apply", "allow-remote-status"]);
    expect(audience.permissions.filter((p) => /remote/.test(p))).toEqual([]);
    // Nothing under src/audience reaches for it.
    expect(read("src/audience/main.tsx")).not.toMatch(/remote/i);
  });
});

describe("US-056 name at the bridge", () => {
  test("US-056-AC1: remoteApply takes port and name together, refuses an invalid one, and announces only while running", async () => {
    const m = createMemoryBridge();
    for (const bad of [{ ...ON, name: "Revamp" }, { ...ON, name: "-revamp" }, { ...ON, name: "" }, { ...ON, name: "a".repeat(33) }, { ...ON, name: "rev amp" }]) {
      await expect(m.host.remoteApply(bad)).rejects.toThrow(/^REMOTE-NAME/);
    }
    for (const bad of [{ ...ON, port: 1023 }, { ...ON, port: 65536 }, { ...ON, port: 8317.5 }]) {
      await expect(m.host.remoteApply(bad)).rejects.toThrow(/^REMOTE-PORT/);
    }
    expect(m.remoteRunning()).toBe(false);
    expect(m.remoteAnnouncements()).toEqual([]);
    expect(await m.host.remoteApply({ ...ON, name: "a".repeat(32) })).toMatchObject({ running: true, name: "a".repeat(32), error: null });
    expect(await m.host.remoteApply({ ...ON, name: "hall-2" })).toMatchObject({ running: true, name: "hall-2" });
    expect(await m.host.remoteApply({ ...ON, enabled: false })).toMatchObject({ running: false, name: null, clients: 0 });
    expect(m.remoteAnnouncements()).toEqual([`announce ${"a".repeat(32)}:8317`, "withdraw", "announce hall-2:8317", "withdraw"]);
  });

  test("US-056-AC2: when the name cannot be announced the server still runs, name null, REMOTE-NAME", async () => {
    const m = createMemoryBridge(null, { remote: { nameFails: true } });
    expect(await m.host.remoteApply(ON)).toEqual({ running: true, port: 8317, addresses: ["192.168.1.10"], clients: 0, name: null, error: "REMOTE-NAME" });
    const offline = createMemoryBridge(null, { remote: { addresses: [] } });
    expect(await offline.host.remoteApply(ON)).toMatchObject({ running: true, addresses: [], error: "REMOTE-NO-NETWORK" });
  });

  test("US-051-AC1: tablets joining and leaving reach the host as status changes", async () => {
    const m = createMemoryBridge();
    const seen: number[] = [];
    const off = await m.host.onRemoteStatus((s) => seen.push(s.clients));
    m.setRemoteClients(2); // ignored while off
    await m.host.remoteApply(ON);
    m.setRemoteClients(2);
    m.setRemoteClients(1);
    off();
    m.setRemoteClients(0);
    expect(seen).toEqual([0, 2, 1]);
    expect((await m.host.remoteStatus()).clients).toBe(0);
  });
});

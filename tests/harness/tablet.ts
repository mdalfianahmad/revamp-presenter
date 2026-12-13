/**
 * Playwright harness for the tablet page (US-052): each worker runs its own copy of session 26's
 * tablet server fixture program (`src-tauri/core/examples/remote_fixture.rs`, already compiled by
 * `playwright.config.ts`) on ports of its own over `dist/`. The real page is served by the real
 * server; states are published through the fixture's loopback control port. A server of its own
 * per worker means parallel workers and both browser projects never share published state, and a
 * test can stop the server and start it again on the same port (US-052-AC9).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test as base, expect } from "./fixtures";

/** First port of the workers' servers (below it: the preview servers and the shared fixture). */
const FIRST_PORT = 4200;
const FIXTURE = resolve("src-tauri/target/debug/examples/remote_fixture");

export interface Stage {
  width: number;
  height: number;
}

export interface Tablet {
  origin: string;
  control: string;
  /** Publish a presenting state as the app does, with the audience window's size. */
  publish(state: unknown, stage?: Stage | null): Promise<void>;
  /** Streams open at the server now. */
  clients(): Promise<number>;
  /** Stop the server (its streams close); `start` brings it back on the same ports with no state published. */
  stop(): Promise<void>;
  start(): Promise<void>;
}

/** The app version the fixture program's events name. */
export const FIXTURE_BUILD = "0.0.0-fixture";

class Server {
  private child: ChildProcess | null = null;
  readonly origin: string;
  readonly control: string;
  constructor(private port: number) {
    this.origin = `http://127.0.0.1:${port}`;
    this.control = `http://127.0.0.1:${port + 1}`;
  }
  async start() {
    if (this.child) return;
    if (!existsSync(FIXTURE)) {
      const built = spawnSync("cargo", ["build", "--quiet", "--manifest-path", "src-tauri/Cargo.toml", "-p", "core", "--example", "remote_fixture"], { stdio: "inherit" });
      if (built.status !== 0) throw new Error("the tablet fixture program did not build");
    }
    this.child = spawn(FIXTURE, ["dist", String(this.port), String(this.port + 1)], { stdio: "ignore" });
    this.child.on("exit", () => (this.child = null));
    for (let i = 0; i < 200; i++) {
      try {
        if ((await fetch(this.control + "/status")).ok) return;
      } catch {
        // not listening yet
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("the tablet fixture server did not start");
  }
  async stop() {
    const child = this.child;
    if (!child) return;
    const exited = new Promise<void>((r) => child.once("exit", () => r()));
    child.kill("SIGKILL");
    await exited;
    this.child = null;
  }
}

export const test = base.extend<{ tablet: Tablet }, { tabletServer: Server }>({
  tabletServer: [
    // eslint-disable-next-line no-empty-pattern -- Playwright needs the object pattern; this fixture uses no other fixture.
    async ({}, use, workerInfo) => {
      const server = new Server(FIRST_PORT + workerInfo.parallelIndex * 2);
      await server.start();
      await use(server);
      await server.stop();
    },
    { scope: "worker" },
  ],
  tablet: [async ({ tabletServer }, use) => {
    await tabletServer.start();
    const publish = async (state: unknown, stage: Stage | null = null) => {
      const r = await fetch(tabletServer.control + "/publish", { method: "POST", body: JSON.stringify({ state, stage }) });
      expect(r.status).toBe(200);
    };
    await publish(null, null);
    await use({
      origin: tabletServer.origin,
      control: tabletServer.control,
      publish,
      clients: async () => ((await (await fetch(tabletServer.control + "/status")).json()) as { clients: number }).clients,
      stop: () => tabletServer.stop(),
      start: async () => {
        await tabletServer.start();
      },
    });
    await tabletServer.start();
  }, { scope: "test" }],
});

export { expect };

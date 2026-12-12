import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const host = process.env.TAURI_DEV_HOST;
const root = import.meta.dirname;

/**
 * Session 7: the Quran data files (`data/*`) as static files of the bundle at `data/<name>`,
 * byte for byte (US-019, US-027-AC3/AC4). The build emits each file's exact bytes; the
 * development server answers them from the repo. Read only: nothing here writes under `data/`.
 */
function bundledData(): Plugin {
  const dir = resolve(root, "data");
  const names = () => readdirSync(dir).filter((n) => !n.startsWith("."));
  return {
    name: "revamp-bundled-data",
    generateBundle() {
      for (const name of names()) {
        this.emitFile({ type: "asset", fileName: `data/${name}`, source: new Uint8Array(readFileSync(resolve(dir, name))) });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const name = path.startsWith("/data/") ? decodeURIComponent(path.slice("/data/".length)) : "";
        if (!names().includes(name)) return next();
        res.setHeader("Content-Type", "application/octet-stream");
        res.end(readFileSync(resolve(dir, name)));
      });
    },
  };
}

// Two pages, one bundle: index.html (host window) and audience.html (audience window).
// spikes/** is never an input here, so spike code cannot reach the bundle.
export default defineConfig(() => ({
  plugins: [react(), bundledData()],
  clearScreen: false,
  build: {
    // WebView2 (Chromium) on Windows, WKWebView (WebKit) on macOS. See docs/TARGETS.md.
    target: ["es2021", "chrome105", "safari15"],
    rollupOptions: {
      input: {
        host: resolve(root, "index.html"),
        audience: resolve(root, "audience.html"),
        // Session 26: the tablet page, served by the tablet server only (src-tauri/core/src/remote).
        remote: resolve(root, "remote.html"),
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  preview: { port: 4173, strictPort: true },
}));

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

const host = process.env.TAURI_DEV_HOST;
const root = import.meta.dirname;

// Two pages, one bundle: index.html (host window) and audience.html (audience window).
// spikes/** is never an input here, so spike code cannot reach the bundle.
export default defineConfig(() => ({
  plugins: [react()],
  clearScreen: false,
  build: {
    // WebView2 (Chromium) on Windows, WKWebView (WebKit) on macOS. See docs/TARGETS.md.
    target: ["es2021", "chrome105", "safari15"],
    rollupOptions: {
      input: {
        host: resolve(root, "index.html"),
        audience: resolve(root, "audience.html"),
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

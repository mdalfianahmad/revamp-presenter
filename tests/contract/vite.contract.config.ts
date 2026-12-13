/**
 * Production build of the contract fixture pages (tests/contract/pages -> tests/contract/dist/, ignored by the `dist/` rule in .gitignore),
 * made with the app's own Vite config (same plugins, same build target) so a library proven
 * here is proven as the app will bundle it. Never part of the app bundle.
 */
import { defineConfig, mergeConfig } from "vite";
import { resolve } from "node:path";
import appConfig from "../../vite.config.ts";

const here = import.meta.dirname;
const base = appConfig({ command: "build", mode: "production" });

export default mergeConfig(
  { ...base, build: { ...base.build, rollupOptions: {} } },
  defineConfig({
    root: resolve(here, "pages"),
    publicDir: resolve(here, "../fixtures/contract"),
    build: {
      outDir: resolve(here, "dist"),
      emptyOutDir: true,
      rollupOptions: { input: { pdf: resolve(here, "pages/pdf.html"), "host-fixture": resolve(here, "pages/host-fixture.html"), sanitize: resolve(here, "pages/sanitize.html"), screenshot: resolve(here, "pages/screenshot.html"), qr: resolve(here, "pages/qr.html"), "qr-screen": resolve(here, "pages/qr-screen.html") } },
    },
    preview: { port: 4174, strictPort: true },
  }),
);

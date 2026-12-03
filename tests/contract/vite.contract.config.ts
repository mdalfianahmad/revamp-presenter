/**
 * Production build of the contract fixture pages (tests/contract/pages -> dist-contract/),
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
      outDir: resolve(here, "../../dist-contract"),
      emptyOutDir: true,
      rollupOptions: { input: { pdf: resolve(here, "pages/pdf.html") } },
    },
    preview: { port: 4174, strictPort: true },
  }),
);

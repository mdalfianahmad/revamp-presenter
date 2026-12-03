import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist/**", "tests/contract/dist/**", "src-tauri/target/**", "src-tauri/gen/**", "test-results/**", "playwright-report/**", "spikes/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // CLAUDE.md: every Tauri or OS call goes through src/platform/ (the bridge).
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/platform/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@tauri-apps/*"], message: "Use the bridge in src/platform/." }] }],
    },
  },
  {
    // CLAUDE.md: time comes from an injectable clock; no Date.now() in logic.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-properties": ["error", { object: "Date", property: "now", message: "Inject a clock." }],
    },
  },
);

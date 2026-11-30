import js from "@eslint/js";
import globals from "globals";

// The site is plain browser scripts (no bundler), loaded in this order:
// settings.js, then core.js, then app.js. Developer tooling is ES modules
// (*.mjs).
export default [
  { ignores: ["node_modules/", "test-results/", "playwright-report/", "blob-report/", "assets/"] },
  js.configs.recommended,
  {
    rules: {
      eqeqeq: ["error", "smart"],
      "no-var": "error",
      "prefer-const": "error",
    },
  },
  {
    // The owner's content file. no-undef is what catches a value written
    // without quotes (photo: assets/portrait.jpg), which otherwise blanks
    // the page.
    files: ["settings.js", "tests/unit/fixtures/*.js"],
    languageOptions: { sourceType: "script", globals: {} },
    rules: { "no-unused-vars": ["error", { varsIgnorePattern: "^SETTINGS$" }] },
  },
  {
    // core.js runs in the browser (adds window.PortfolioCore) and in Node
    // (module.exports), so it may only use what both have.
    files: ["core.js"],
    languageOptions: {
      sourceType: "script",
      globals: { URL: "readonly", module: "readonly" },
    },
    rules: { "no-implicit-globals": "error" },
  },
  {
    files: ["app.js"],
    languageOptions: {
      sourceType: "script",
      globals: { ...globals.browser, SETTINGS: "readonly" },
    },
    rules: { "no-implicit-globals": "error" },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { sourceType: "module", globals: { ...globals.node } },
  },
  {
    // Browser tests run some callbacks inside the page.
    files: ["tests/e2e/**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];

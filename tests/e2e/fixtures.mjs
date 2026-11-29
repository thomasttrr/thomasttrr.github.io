import { test as base, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export { expect };

export const FORM_ENDPOINT = "https://api.web3forms.com/submit";
export const REAL_SETTINGS = readFileSync(fileURLToPath(new URL("../../settings.js", import.meta.url)), "utf8");

// Every test gets:
// - pageErrors: uncaught errors and console.error lines, so a test can
//   assert the page stayed clean;
// - a guard so no test can reach the real Web3Forms endpoint (a test that
//   needs it registers its own route, which takes priority).
export const test = base.extend({
  pageErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
      });
      await page.route(FORM_ENDPOINT, (route) =>
        route.fulfill({ status: 599, contentType: "application/json", body: '{"success":false,"message":"Unmocked request in a test"}' })
      );
      await use(errors);
    },
    { auto: true },
  ],
});

// Serve a different settings.js for this page only.
export async function useSettings(page, source) {
  await page.route("**/settings.js", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: source })
  );
}

// The real settings.js with some text swapped, failing loudly if the text
// to swap is not there (so tests notice when settings.js changes).
export function editSettings(edits) {
  let source = REAL_SETTINGS;
  for (const [from, to] of edits) {
    if (!source.includes(from)) throw new Error(`settings.js no longer contains: ${from}`);
    source = source.replace(from, to);
  }
  return source;
}

export async function openSite(page, path = "/") {
  await page.goto(path);
  await expect(page.locator(".card")).toBeVisible();
}

export function tab(page, name) {
  return page.getByRole("tab", { name: new RegExp(`^(\\d+\\s*)?${name}$`) });
}

import { test, expect, openSite, useSettings, editSettings, REAL_SETTINGS } from "./fixtures.mjs";

const lineOf = (text) => REAL_SETTINGS.slice(0, REAL_SETTINGS.indexOf(text)).split("\n").length;

test("a value without quotes names its line instead of blanking the page", async ({ page }) => {
  await useSettings(page, editSettings([['photo: "assets/portrait.jpg"', "photo: assets/portrait.jpg"]]));
  await page.goto("/");
  const boot = page.locator(".boot");
  await expect(boot).toContainText(`line ${lineOf("photo:")}`);
  await expect(boot).toContainText("needs quotes");
});

test("a missing comma names a line too", async ({ page }) => {
  await useSettings(page, editSettings([['photo: "assets/portrait.jpg",', 'photo: "assets/portrait.jpg"']]));
  await page.goto("/");
  await expect(page.locator(".boot")).toContainText(/problem on line \d+/);
});

test("a settings.js that fails to load says so", async ({ page }) => {
  await page.route("**/settings.js", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  await expect(page.locator(".boot")).toContainText("Couldn't load settings.js");
});

test("a core.js that fails to load says so", async ({ page }) => {
  await page.route("**/core.js", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".boot")).toContainText("core.js");
});

test("?check shows the settings check, and the page still works", async ({ page }) => {
  await useSettings(page, editSettings([['accent: "#ffffff",', 'accent: "#ffffff",\n  skils: ["x"],']]));
  await openSite(page, "/?check");
  const panel = page.getByRole("complementary", { name: "Settings check" });
  await expect(panel).toContainText("1 error(s)");
  await expect(panel).toContainText('Did you mean "skills"?');
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
});

test("?check on clean settings says there are no problems", async ({ page, pageErrors }) => {
  await openSite(page, "/?check");
  await expect(page.getByRole("complementary", { name: "Settings check" })).toContainText("no problems");
  expect(pageErrors).toEqual([]);
});

test("without ?check, clean settings show no panel", async ({ page }) => {
  await openSite(page);
  await expect(page.locator(".settings-check")).toHaveCount(0);
});

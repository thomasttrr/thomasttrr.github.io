import { test, expect, openSite, tab } from "./fixtures.mjs";

const TABS = [
  { name: "About", hash: "#about", panel: "#panel-about" },
  { name: "Work", hash: "#work", panel: "#panel-experience" },
  { name: "Certs", hash: "#certs", panel: "#panel-certifications" },
  { name: "Projects", hash: "#projects", panel: "#panel-projects" },
  { name: "Contact", hash: "#contact", panel: "#panel-contact" },
];

test("renders the profile card with every section and no errors", async ({ page, pageErrors }) => {
  await openSite(page);
  await expect(page.getByRole("heading", { level: 1, name: "Thomas Tucker" })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(TABS.length);
  await expect(tab(page, "About")).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/#about$/);
  expect(pageErrors).toEqual([]);
});

test("each tab shows its own section and updates the address", async ({ page, pageErrors }) => {
  await openSite(page);
  for (const item of TABS) {
    await tab(page, item.name).click();
    await expect(tab(page, item.name)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(item.panel)).toBeVisible();
    await expect(page.locator(".panel:not([hidden])")).toHaveCount(1);
    await expect(page).toHaveURL(new RegExp(`${item.hash}$`));
  }
  expect(pageErrors).toEqual([]);
});

test("a deep link opens that section, and Back returns to the previous one", async ({ page }) => {
  await openSite(page, "/#projects");
  await expect(page.locator("#panel-projects")).toBeVisible();
  await tab(page, "Work").click();
  await expect(page.locator("#panel-experience")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#panel-projects")).toBeVisible();
  await expect(tab(page, "Projects")).toHaveAttribute("aria-selected", "true");
});

test("arrow keys move between tabs", async ({ page }) => {
  await openSite(page);
  await tab(page, "About").focus();
  await page.keyboard.press("ArrowDown");
  await expect(tab(page, "Work")).toBeFocused();
  await expect(page.locator("#panel-experience")).toBeVisible();
  await page.keyboard.press("End");
  await expect(tab(page, "Contact")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(tab(page, "About")).toBeFocused();
});

for (const [size, layout] of [
  [{ width: 1280, height: 900 }, "split"],
  [{ width: 768, height: 1024 }, "card"],
  [{ width: 382, height: 800 }, "flow"],
  [{ width: 1280, height: 450 }, "flow"],
]) {
  test(`uses the ${layout} layout at ${size.width}x${size.height}`, async ({ page, pageErrors }) => {
    await page.setViewportSize(size);
    await openSite(page);
    const mode = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim());
    expect(mode).toBe(layout);
    for (const name of ["Work", "Contact", "About"]) {
      await tab(page, name).click();
      await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
    }
    expect(pageErrors).toEqual([]);
  });
}

test("About offers the resume as a download", async ({ page, request }) => {
  await openSite(page);
  const link = page.locator("#panel-about").getByRole("link", { name: "Resume" });
  await expect(link).toHaveAttribute("download", "");
  const href = await link.getAttribute("href");
  const response = await request.get(href);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("pdf");
});

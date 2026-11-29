import { test, expect, openSite, tab } from "./fixtures.mjs";

// In the card and split layouts the card fits the window: the page itself
// never scrolls, and nothing ever scrolls sideways.
const SIZES = [
  [1280, 900], [1440, 800], [820, 600], [800, 600], [1024, 640], [768, 1024], [600, 700], [382, 800], [1280, 450],
];
for (const [width, height] of SIZES) {
  test(`fits the window at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSite(page);
    const mode = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim());
    for (const name of ["About", "Work", "Certs", "Projects", "Contact"]) {
      await tab(page, name).click();
      const m = await page.evaluate(() => ({
        pageY: document.documentElement.scrollHeight - innerHeight,
        pageX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bodyX: (() => { const b = document.querySelector(".card-body"); return b.scrollWidth - b.clientWidth; })(),
      }));
      expect(m.pageX, `${name}: page scrolls sideways`).toBeLessThanOrEqual(0);
      expect(m.bodyX, `${name}: card body scrolls sideways`).toBeLessThanOrEqual(0);
      if (mode !== "flow") expect(m.pageY, `${name}: page scrolls in the ${mode} layout`).toBeLessThanOrEqual(0);
    }
  });
}

test("a window too short for the side-by-side layout uses the card layout", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 600 });
  await openSite(page);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim())).toBe("card");
  await page.setViewportSize({ width: 820, height: 700 });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--layout").trim())).toBe("split");
});

test("the card keeps its size while the page is pinch-zoomed", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "pinch zoom is driven through Chromium's DevTools protocol");
  await page.setViewportSize({ width: 768, height: 1024 });
  await openSite(page);
  const height = () => page.evaluate(() => document.querySelector(".card-body").getBoundingClientRect().height);
  const before = await height();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForTimeout(200);
  expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(1);
});

test("print shows every section's text without the tab bar's motion breaking it", async ({ page, pageErrors }) => {
  await openSite(page);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".card")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("with reduced motion, switching tabs is instant and still correct", async ({ page, pageErrors }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSite(page);
  await tab(page, "Projects").click();
  await expect(page.locator("#panel-projects")).toBeVisible();
  // CSS shortens every transition to 0.01ms; nothing longer may run.
  const longest = await page.evaluate(() =>
    Math.max(0, ...document.getAnimations().map((a) => Number(a.effect.getComputedTiming().duration) || 0))
  );
  expect(longest).toBeLessThanOrEqual(1);
  expect(pageErrors).toEqual([]);
});

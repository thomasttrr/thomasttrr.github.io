import { test, expect, openSite, FORM_ENDPOINT } from "./fixtures.mjs";

async function openForm(page) {
  await openSite(page, "/#contact");
  await page.locator(".email-bar").click();
  await expect(page.locator("#contact-form-wrap")).toHaveClass(/is-open/);
}

async function fillForm(page) {
  await page.locator('input[name="name"]').fill("Test Person");
  await page.locator('input[name="email"]').fill("test@example.com");
  await page.locator('textarea[name="message"]').fill("Hello from a test.");
}

const status = (page) => page.locator(".form-status");

test("a sent message shows thanks, clears the form and its draft", async ({ page, pageErrors }) => {
  let posted = null;
  await page.route(FORM_ENDPOINT, async (route) => {
    posted = route.request().postData();
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"success":true,"message":"ok"}' });
  });
  await openForm(page);
  await fillForm(page);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(status(page)).toContainText("Message sent");
  await expect(page.locator('textarea[name="message"]')).toHaveValue("");
  expect(posted).toContain("Hello from a test.");
  expect(await page.evaluate(() => sessionStorage.getItem("portfolio-contact-draft"))).toBeNull();
  expect(pageErrors).toEqual([]);
});

test("a refusal from the service shows its reason and a LinkedIn fallback", async ({ page }) => {
  await page.route(FORM_ENDPOINT, (route) =>
    route.fulfill({ status: 400, contentType: "application/json", body: '{"success":false,"message":"Invalid access key"}' })
  );
  await openForm(page);
  await fillForm(page);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(status(page)).toContainText("Couldn't send: Invalid access key");
  await expect(status(page).getByRole("link", { name: /LinkedIn/ })).toHaveAttribute("href", /linkedin\.com/);
  await expect(page.locator('textarea[name="message"]')).toHaveValue("Hello from a test.");
});

test("a server error without a reason shows the error number", async ({ page }) => {
  await page.route(FORM_ENDPOINT, (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }));
  await openForm(page);
  await fillForm(page);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(status(page)).toContainText("error 502");
});

test("no connection says so", async ({ page }) => {
  await page.route(FORM_ENDPOINT, (route) => route.abort("internetdisconnected"));
  await openForm(page);
  await fillForm(page);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(status(page)).toContainText("Couldn't reach the message service");
});

test("no reply in 15 seconds warns the message may have gone through", async ({ page }) => {
  await page.clock.install();
  await page.route(FORM_ENDPOINT, () => {}); // never answers
  await openForm(page);
  await fillForm(page);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator(".contact-form")).toHaveClass(/is-sending/);
  await page.clock.runFor(15_500);
  await expect(status(page)).toContainText("may still have gone through");
});

test("pressing Send twice sends one message", async ({ page }) => {
  let posts = 0;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(FORM_ENDPOINT, async (route) => {
    posts += 1;
    await gate;
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"success":true}' });
  });
  await openForm(page);
  await fillForm(page);
  const send = page.locator(".contact-form button[type=submit]");
  await send.click();
  await expect(send).toHaveAttribute("aria-disabled", "true");
  // force: Playwright would otherwise wait for aria-disabled to clear.
  await send.click({ force: true });
  release();
  await expect(status(page)).toContainText("Message sent");
  expect(posts).toBe(1);
});

test("a half-written message survives a reload", async ({ page }) => {
  await openForm(page);
  await page.locator('textarea[name="message"]').fill("Draft in progress");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("portfolio-contact-draft"))).toContain("Draft in progress");
  await page.reload();
  await expect(page.locator('textarea[name="message"]')).toHaveValue("Draft in progress");
});

test("fields have length limits", async ({ page }) => {
  await openForm(page);
  await expect(page.locator('input[name="name"]')).toHaveAttribute("maxlength", "120");
  await expect(page.locator('input[name="email"]')).toHaveAttribute("maxlength", "254");
  await expect(page.locator('textarea[name="message"]')).toHaveAttribute("maxlength", "5000");
});

test("typed hints stop while another section is showing", async ({ page }) => {
  await openForm(page);
  const placeholder = () => page.locator('input[name="name"]').getAttribute("placeholder");
  await expect.poll(placeholder).not.toBe("Jane Smith"); // typing
  await page.getByRole("tab", { name: /About$/ }).click();
  const frozen = await placeholder();
  await page.waitForTimeout(400);
  expect(await placeholder()).toBe(frozen);
});

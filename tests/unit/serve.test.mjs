import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, sep } from "node:path";
import { once } from "node:events";
import { ROOT, createStaticServer, resolveRequestPath } from "../../scripts/serve.mjs";

test("maps site paths to files inside the repo", () => {
  assert.equal(resolveRequestPath(ROOT, "/"), resolve(ROOT, "index.html"));
  assert.equal(resolveRequestPath(ROOT, "/app.js"), resolve(ROOT, "app.js"));
  assert.equal(resolveRequestPath(ROOT, "/assets/portrait.jpg"), resolve(ROOT, "assets", "portrait.jpg"));
});

test("refuses paths that escape the repo or reach dot-folders", () => {
  for (const path of [
    "/../package.json",
    "/%2e%2e/%2e%2e/secret",
    "/assets/..%2f..%2f..%2fwindows",
    "/.git/config",
    "/.github/workflows/ci.yml",
    "/%E0%A4%A",
    "/a%00b",
  ]) {
    const file = resolveRequestPath(ROOT, path);
    assert.ok(file === "" || file.startsWith(ROOT + sep), `${path} -> ${file}`);
    assert.ok(!file.includes(`${sep}.git`), `${path} must not reach .git`);
  }
  assert.equal(resolveRequestPath(ROOT, "/.git/config"), "");
  assert.equal(resolveRequestPath(ROOT, "/%E0%A4%A"), "");
});

test("serves files with a content type and 404s missing ones", async () => {
  const server = createStaticServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(`${base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.match(await page.text(), /<main id="app">/);

    const script = await fetch(`${base}/app.js`);
    assert.match(script.headers.get("content-type"), /javascript/);

    assert.equal((await fetch(`${base}/missing.js`)).status, 404);
    assert.equal((await fetch(`${base}/.git/HEAD`)).status, 403);
    assert.equal((await fetch(`${base}/`, { method: "POST" })).status, 405);
  } finally {
    server.close();
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkSource, formatProblems, ROOT } from "../../scripts/check-settings.mjs";

const SOURCE = readFileSync(new URL("../../settings.js", import.meta.url), "utf8");
const lineOf = (text) => SOURCE.slice(0, SOURCE.indexOf(text)).split("\n").length;

function swap(from, to) {
  assert.ok(SOURCE.includes(from), `settings.js no longer contains: ${from}`);
  return SOURCE.replace(from, to);
}

test("the real settings.js has no problems", () => {
  assert.deepEqual(checkSource(SOURCE), []);
});

test("a value without quotes is reported on its own line", () => {
  const [problem, ...rest] = checkSource(swap('photo: "assets/portrait.jpg"', "photo: assets/portrait.jpg"));
  assert.equal(rest.length, 0);
  assert.equal(problem.level, "error");
  assert.equal(problem.line, lineOf('photo: "assets/portrait.jpg"'));
  assert.match(problem.message, /assets needs quotes/);
});

test("a missing comma is reported at the spot it breaks", () => {
  const [problem] = checkSource(swap('photo: "assets/portrait.jpg",', 'photo: "assets/portrait.jpg"'));
  assert.equal(problem.level, "error");
  assert.ok(problem.line > lineOf("photo:") && problem.line <= lineOf("photo:") + 4, `line ${problem.line}`);
  assert.match(problem.message, /missing comma/);
});

test("rule problems point at the line of the setting", () => {
  const problems = checkSource(swap('accent: "#ffffff",', 'accent: "#ffffff",\n  skils: ["x"],'));
  assert.equal(problems.length, 1);
  assert.equal(problems[0].line, lineOf('accent: "#ffffff"') + 1);
  assert.match(problems[0].message, /Did you mean "skills"/);
});

test("links to files that don't exist are errors", () => {
  const [problem] = checkSource(swap("assets/portrait.jpg", "assets/missing.jpg"));
  assert.equal(problem.where, "photo");
  assert.equal(problem.line, lineOf("photo:"));
  assert.match(problem.message, /isn't in the site's files/);
});

test("GitHub annotations carry the file and line", () => {
  const lines = formatProblems([{ level: "error", line: 4, column: 2, where: "photo", message: "50% done\nnext" }], { github: true });
  assert.deepEqual(lines, ["::error file=settings.js,line=4,col=2::photo: 50%25 done%0Anext"]);
});

test("the command exits 0 on the real file and 1 on a broken one", () => {
  const script = fileURLToPath(new URL("../../scripts/check-settings.mjs", import.meta.url));
  const ok = spawnSync(process.execPath, [script], { cwd: ROOT, encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "" } });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /no problems found/);
  const broken = spawnSync(process.execPath, [script, "tests/unit/fixtures/broken-settings.js"], { cwd: ROOT, encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "" } });
  assert.equal(broken.status, 1, broken.stderr);
  assert.match(broken.stdout, /broken-settings|settings\.js:\d+:\d+\s+error/);
});

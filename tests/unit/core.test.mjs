import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const core = require("../../core.js");

const SETTINGS_SOURCE = readFileSync(new URL("../../settings.js", import.meta.url), "utf8");
const realSettings = () => vm.runInNewContext(`${SETTINGS_SOURCE}\n;SETTINGS`, {}, { filename: "settings.js" });

// A small valid settings object; each test changes one thing.
function base(extra = {}) {
  return {
    name: "Ada Lovelace",
    title: "Analyst",
    about: ["First paragraph."],
    contact: { formKey: "0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d", github: "https://github.com/ada" },
    ...extra,
  };
}

const check = (settings) => core.normalizeSettings(settings);
const issueAt = (issues, where) => {
  const found = issues.find((issue) => issue.where === where);
  assert.ok(found, `no issue at ${where}. Issues: ${JSON.stringify(issues.map(core.formatIssue))}`);
  return found;
};

test("the real settings.js reads with no problems", () => {
  const { model, issues } = check(realSettings());
  assert.deepEqual(issues.map(core.formatIssue), []);
  assert.equal(model.name, "Thomas Tucker");
  assert.deepEqual(
    core.visibleTabs(model).map((tab) => tab.hash),
    ["about", "work", "certs", "projects", "contact"]
  );
});

test("a small valid settings object has no problems", () => {
  assert.deepEqual(check(base()).issues, []);
});

test("tab addresses map to sections, and nothing else does", () => {
  assert.equal(core.tabFromHash("#work"), "experience");
  assert.equal(core.tabFromHash("#Experience"), "experience");
  assert.equal(core.tabFromHash("certs"), "certifications");
  assert.equal(core.tabFromHash("#about "), "about");
  for (const hash of ["", "#", "#constructor", "#__proto__", "#toString", null, undefined]) {
    assert.equal(core.tabFromHash(hash), "", String(hash));
  }
});

test("safeHref keeps web, mailto and on-site links", () => {
  for (const href of ["https://example.com/a?b=c#d", "http://example.com", "mailto:hi@example.com", "assets/resume.pdf", "/about", "#contact", "./x.png"]) {
    assert.equal(core.safeHref(href), href);
  }
  assert.equal(core.safeHref("  https://example.com  "), "https://example.com");
});

test("safeHref refuses links that could run code or lead somewhere unexpected", () => {
  for (const href of [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,hi",
    "vbscript:x",
    "file:///C:/x",
    "//evil.example",
    "/\\evil.example",
    "https:\\\\evil.example",
    "java\tscript:alert(1)",
    "\u0001javascript:alert(1)",
    "https://",
    "https:// example.com",
    'x"y',
    "<x>",
    "",
    null,
    {},
  ]) {
    assert.equal(core.safeHref(href), "", JSON.stringify(href));
  }
});

test("handle shows the last part of a profile link", () => {
  assert.equal(core.handle("https://github.com/thomasttrr"), "thomasttrr");
  assert.equal(core.handle("https://www.linkedin.com/in/some-one/"), "some-one");
  assert.equal(core.handle("https://example.com/caf%C3%A9"), "café");
  assert.equal(core.handle("https://example.com/%E0%A4%A"), "%E0%A4%A");
  assert.equal(core.handle("https://example.com"), "");
  assert.equal(core.handle("assets/x.pdf"), "");
});

test("initials come from the first and last name", () => {
  assert.equal(core.initials("Thomas Tucker"), "TT");
  assert.equal(core.initials("Mary Ann Smith"), "MS");
  assert.equal(core.initials("  ada  "), "AD");
  assert.equal(core.initials(""), "•");
});

test("unknown settings are reported with a likely fix", () => {
  const { issues } = check(base({ skils: ["SQL"], work: [], email: "a@b.co", resume: "cv.pdf", zzzz: 1 }));
  assert.match(issueAt(issues, "skils").message, /Did you mean "skills"\?/);
  assert.match(issueAt(issues, "work").message, /Did you mean "experience"\?/);
  assert.match(issueAt(issues, "email").message, /contact form/);
  assert.match(issueAt(issues, "resume").message, /belongs inside contact/);
  assert.match(issueAt(issues, "zzzz").message, /The settings here are:/);
  assert.equal(issues.length, 5);
  assert.ok(issues.every((issue) => issue.level === "error"));
});

test("unknown keys inside items and contact are reported too", () => {
  const { issues } = check(base({ projects: [{ name: "Demo", url: "https://example.com" }], contact: { cv: "cv.pdf" } }));
  assert.match(issueAt(issues, 'projects → #1 "Demo" → url').message, /"url" is not a setting/);
  assert.match(issueAt(issues, "contact → cv").message, /Did you mean "resume"\?/);
});

test("email addresses and phone numbers are flagged wherever they are written", () => {
  const { issues } = check(
    base({ about: ["Write to me at ada@example.com."], experience: [{ role: "Analyst", summary: "Call (555) 123-4567" }] })
  );
  assert.equal(issueAt(issues, "about → #1").level, "error");
  assert.equal(issueAt(issues, 'experience → #1 "Analyst" → summary').level, "warning");
});

test("year ranges and long numbers are not mistaken for phone numbers", () => {
  const { issues } = check(base({ about: ["2019-2021 2022-2024", "Printed 1,250,000 sheets", "Order 12345678901234"] }));
  assert.deepEqual(issues, []);
});

test("a link missing https:// is fixed, and http:// is flagged", () => {
  const { model, issues } = check(base({ contact: { github: "github.com/ada", linkedin: "http://www.linkedin.com/in/ada" } }));
  assert.equal(model.contact.github, "https://github.com/ada");
  assert.equal(issueAt(issues, "contact → github").level, "warning");
  assert.equal(model.contact.linkedin, "http://www.linkedin.com/in/ada");
  assert.match(issueAt(issues, "contact → linkedin").message, /https:\/\//);
});

test("file paths are never mistaken for web addresses", () => {
  const { model, issues } = check(base({ photo: "assets/portrait.jpg", contact: { resume: "Resume.pdf" } }));
  assert.equal(model.photo, "assets/portrait.jpg");
  assert.equal(model.contact.resume, "Resume.pdf");
  assert.deepEqual(issues, []);
});

test("an unsafe link is hidden and reported with where it is", () => {
  const { model, issues } = check(base({ projects: [{ name: "Demo", link: "javascript:alert(1)" }] }));
  assert.equal(model.projects[0].link, "");
  const issue = issueAt(issues, 'projects → #1 "Demo" → link');
  assert.equal(issue.level, "error");
  assert.deepEqual(issue.path, ["projects", 0, "link"]);
  assert.equal(issue.value, "javascript:alert(1)");
});

test("profile links that point at the wrong site are flagged", () => {
  const { issues } = check(base({ contact: { linkedin: "https://example.com/ada", github: "https://gitlab.com/ada" } }));
  assert.match(issueAt(issues, "contact → linkedin").message, /not linkedin\.com/);
  assert.match(issueAt(issues, "contact → github").message, /not github\.com/);
});

test("a contact form key that isn't a Web3Forms key is an error", () => {
  const { model, issues } = check(base({ contact: { formKey: "abc123" } }));
  assert.equal(issueAt(issues, "contact → formKey").level, "error");
  assert.equal(model.contact.formKey, "abc123");
});

test("accent colors: invalid ones fall back, dark ones are flagged", () => {
  let result = check(base({ accent: "blue" }));
  assert.equal(result.model.accent, "");
  assert.equal(issueAt(result.issues, "accent").level, "warning");
  result = check(base({ accent: "#111" }));
  assert.equal(result.model.accent, "#111");
  assert.match(issueAt(result.issues, "accent").message, /dark/);
  assert.deepEqual(check(base({ accent: "#7dd3fc" })).issues, []);
});

test("text where a list belongs is shown, with a warning", () => {
  const { model, issues } = check(base({ about: "One paragraph." }));
  assert.deepEqual(model.about, ["One paragraph."]);
  assert.equal(issueAt(issues, "about").level, "warning");
});

test("plain skills become one unnamed group", () => {
  const { model, issues } = check(base({ skills: ["SQL", " Python "] }));
  assert.deepEqual(model.skills, [{ group: "", items: ["SQL", "Python"] }]);
  assert.deepEqual(issues, []);
});

test("skills that mix plain items with groups keep the groups", () => {
  const { model, issues } = check(base({ skills: ["Loose", { group: "Data", items: ["SQL"] }] }));
  assert.deepEqual(model.skills, [{ group: "Data", items: ["SQL"] }]);
  assert.match(issueAt(issues, "skills").message, /"Loose" is hidden/);
});

test("list items: wrong types and missing names are errors, empty items are warnings", () => {
  const { model, issues } = check(
    base({ experience: ["Analyst at Acme", { dates: "2020 – Now" }, {}, { role: "Analyst", dates: "2020 – Present" }] })
  );
  assert.equal(model.experience.length, 1);
  assert.equal(model.experience[0].current, true);
  assert.equal(issueAt(issues, "experience → #1").level, "error");
  assert.match(issueAt(issues, "experience → #2").message, /has no role, company or summary/);
  assert.equal(issueAt(issues, "experience → #3").level, "warning");
});

test("numbers are accepted as text", () => {
  const { model, issues } = check(base({ education: [{ name: "BSc", school: "State", year: 2024 }] }));
  assert.equal(model.education[0].meta, "State · 2024");
  assert.deepEqual(issues, []);
});

test("SETTINGS that isn't a { } group is one clear error", () => {
  for (const raw of [null, undefined, [], "text", 5]) {
    const { model, issues } = check(raw);
    assert.equal(issues.length, 1, JSON.stringify(raw));
    assert.equal(issues[0].level, "error");
    assert.deepEqual(core.visibleTabs(model), []);
  }
});

test("only sections with content get a tab, numbered in order", () => {
  const { model } = check({
    name: "Ada",
    projects: [{ name: "P" }],
    tabs: { projects: "Things I built" },
    contact: { github: "https://github.com/ada" },
  });
  assert.deepEqual(core.visibleTabs(model), [
    { id: "projects", hash: "projects", label: "Things I built", number: "01" },
    { id: "contact", hash: "contact", label: "Contact", number: "02" },
  ]);
});

test("an empty settings file warns that the page has nothing to show", () => {
  const { issues } = check({ name: "Ada" });
  assert.match(issueAt(issues, "settings").message, /nothing to show/);
});

test("structured data uses absolute links, drops the hash, and never throws", () => {
  const { model } = check(realSettings());
  const data = core.personJsonLd(model, "https://thomasttrr.github.io/?check#contact");
  assert.equal(data.url, "https://thomasttrr.github.io/");
  assert.equal(data.image, "https://thomasttrr.github.io/assets/portrait.jpg");
  assert.ok(data.sameAs.length > 0 && data.sameAs.every((href) => href.startsWith("https://")));
  assert.doesNotMatch(JSON.stringify(data), /[a-z0-9]@[a-z0-9-]+\.[a-z]/i);
  const offline = core.personJsonLd(model, "not a url");
  assert.equal(offline.url, undefined);
  assert.equal(offline.image, undefined);
});

test("formatIssue gives one readable line", () => {
  assert.equal(core.formatIssue({ where: "accent", message: "is dark." }), "accent: is dark.");
});

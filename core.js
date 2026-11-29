/* Portfolio core.
 *
 * Turns SETTINGS (settings.js) into the data the page shows, and lists
 * anything in settings.js that could not be used, each with a plain reason.
 * Nothing in this file touches the page, so the very same rules run in the
 * browser (app.js), in the settings check (scripts/check-settings.mjs) and
 * in the unit tests.
 *
 * In the browser this is a plain script that adds one global,
 * PortfolioCore. In Node it is a CommonJS module.
 */
(function (root, factory) {
  "use strict";
  const core = factory();
  if (typeof module === "object" && module && module.exports) module.exports = core;
  else root.PortfolioCore = core;
})(globalThis, function () {
  "use strict";

  // ---------- Sections ----------

  // The one table of tabs. id: the name in code and in settings.tabs.
  // hash: the address (#work). label: the default tab name. aliases: other
  // addresses that open the same tab.
  const TABS = Object.freeze(
    [
      { id: "about", hash: "about", label: "About", aliases: [] },
      { id: "experience", hash: "work", label: "Work", aliases: ["experience"] },
      { id: "certifications", hash: "certs", label: "Certs", aliases: ["certifications"] },
      { id: "projects", hash: "projects", label: "Projects", aliases: [] },
      { id: "contact", hash: "contact", label: "Contact", aliases: [] },
    ].map((tab) => Object.freeze({ ...tab, aliases: Object.freeze(tab.aliases) }))
  );

  const HASHES = new Map();
  for (const tab of TABS) {
    for (const name of [tab.id, tab.hash, ...tab.aliases]) HASHES.set(name, tab.id);
  }

  // "#Work" -> "experience". Unknown hashes give "" (a Map, so "#constructor"
  // and friends can never match something inherited).
  function tabFromHash(hash) {
    const key = String(hash == null ? "" : hash)
      .replace(/^#/, "")
      .trim()
      .toLowerCase();
    return HASHES.get(key) || "";
  }

  // ---------- Small helpers ----------

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function text(value) {
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    return "";
  }

  function clip(value, max = 60) {
    const s = String(value);
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  }

  function describe(value) {
    if (Array.isArray(value)) return "a list in [ ]";
    if (value === null) return "null";
    if (typeof value === "object") return "a group in { }";
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number") return "a number";
    return typeof value;
  }

  // ---------- Links ----------

  const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
  // A web address typed without https://, e.g. github.com/name. Only used on
  // values that have no scheme, so file paths like assets/resume.pdf pass.
  const BARE_DOMAIN =
    /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|app|co|ai|me|edu|gov|us|uk|ca|de|info|xyz|page|site|tech|link|ly|gg|tv|so|sh|to)(?:[/?#:]|$)/i;

  // Spaces, quotes, angle brackets, backslashes and control characters never
  // belong in a link here. Browsers quietly rewrite some of them (a \ becomes
  // a /, leading control characters vanish), which is how a harmless-looking
  // value turns into a different address.
  function hasUnsafeCharacter(value) {
    for (let i = 0; i < value.length; i += 1) {
      const code = value.charCodeAt(i);
      if (code <= 0x20 || code === 0x7f) return true;
    }
    return /[\s"<>\\]/.test(value);
  }

  // A link from settings.js that is safe to put in href/src, or "".
  // Allowed: https/http web addresses, mailto:, and paths on this site.
  function safeHref(value) {
    const raw = text(value);
    if (!raw || hasUnsafeCharacter(raw) || raw.startsWith("//")) return "";
    const scheme = SCHEME.exec(raw);
    if (!scheme) return raw;
    const name = scheme[1].toLowerCase();
    if (name === "mailto") return raw;
    if (name !== "http" && name !== "https") return "";
    try {
      return new URL(raw).hostname ? raw : "";
    } catch {
      return "";
    }
  }

  function isExternal(href) {
    return /^https?:/i.test(String(href || ""));
  }

  function hostOf(href) {
    try {
      return new URL(href).hostname.toLowerCase();
    } catch {
      return "";
    }
  }

  // The last path part of a profile URL, e.g. "thomasttrr" from
  // https://github.com/thomasttrr, shown as a quiet hint on the row.
  function handle(href) {
    if (!isExternal(href)) return "";
    let last;
    try {
      const parts = new URL(href).pathname.split("/").filter(Boolean);
      last = parts.length ? parts[parts.length - 1] : "";
    } catch {
      return "";
    }
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  }

  function initials(name) {
    const parts = text(name).split(/\s+/).filter(Boolean);
    if (!parts.length) return "•";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  // ---------- Colors ----------

  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

  function luminance(hex) {
    let digits = hex.slice(1);
    if (digits.length === 3) digits = digits.replace(/./g, "$&$&");
    const channel = (offset) => {
      const c = parseInt(digits.slice(offset, offset + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  }

  // ---------- The settings report ----------

  const ROOT = Object.freeze({ path: Object.freeze([]), label: "settings" });

  function at(parent, key, name) {
    const label = name || (typeof key === "number" ? `#${key + 1}` : String(key));
    return {
      path: parent.path.concat(key),
      label: parent.path.length ? `${parent.label} → ${label}` : label,
    };
  }

  // Adds the item's own name to its label: projects → #3 "LogMyMoto".
  function named(where, title) {
    const name = text(title);
    return name ? { path: where.path, label: `${where.label} "${clip(name, 40)}"` } : where;
  }

  // The name an item goes by in messages: a project's name, a job's role, a
  // skill group's title.
  function itemTitle(item) {
    return text(item.name) || text(item.role) || text(item.company) || text(item.group);
  }

  function createReport() {
    const issues = [];
    const add = (level) => (where, message, extra) => {
      const issue = { level, where: where.label, path: where.path.slice(), message };
      if (extra && extra.value !== undefined) issue.value = extra.value;
      issues.push(issue);
    };
    return { issues, error: add("error"), warn: add("warning") };
  }

  function formatIssue(issue) {
    return `${issue.where}: ${issue.message}`;
  }

  // ---------- Unknown keys ----------

  // Common other names for settings, so a typo gets a useful suggestion.
  const ALIASES = {
    work: "experience",
    jobs: "experience",
    job: "experience",
    certs: "certifications",
    certificates: "certifications",
    courses: "certifications",
    bio: "about",
    summary: "about",
    headline: "title",
    city: "location",
    portrait: "photo",
    image: "photo",
    avatar: "photo",
    status: "openToWork",
    available: "openToWork",
    cv: "resume",
    color: "accent",
    colour: "accent",
  };

  // Keys left out on purpose, with the reason.
  const PRIVATE_KEYS = {
    email: "The site keeps the email address out of its code on purpose: messages arrive through the contact form (contact.formKey).",
    mail: "The site keeps the email address out of its code on purpose: messages arrive through the contact form (contact.formKey).",
    phone: "Phone numbers stay off the site on purpose.",
    tel: "Phone numbers stay off the site on purpose.",
  };

  function distance(a, b) {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      let previous = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const above = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
        previous = above;
      }
    }
    return row[b.length];
  }

  function suggest(key, allowed) {
    const lower = key.toLowerCase();
    const alias = ALIASES[lower];
    if (alias && allowed.includes(alias)) return alias;
    let best = "";
    let bestScore = Infinity;
    for (const option of allowed) {
      const score = option.toLowerCase() === lower ? 0 : distance(lower, option.toLowerCase());
      if (score < bestScore) {
        best = option;
        bestScore = score;
      }
    }
    return bestScore <= Math.max(1, Math.floor(best.length / 3)) ? best : "";
  }

  // Settings that live inside contact: { }, for a clearer message when one
  // is written at the top level instead.
  const TOP_LEVEL_MOVES = {
    formkey: "contact: { … } as formKey",
    linkedin: "contact: { … }",
    github: "contact: { … }",
    resume: "contact: { … }",
    cv: "contact: { … } as resume",
  };

  function checkKeys(report, object, allowed, where, moves = {}) {
    for (const key of Object.keys(object)) {
      if (allowed.includes(key)) continue;
      const keyWhere = at(where, key);
      const lower = key.toLowerCase();
      const reason = PRIVATE_KEYS[lower];
      if (reason) {
        report.error(keyWhere, `"${key}" is not used. ${reason}`);
        continue;
      }
      if (moves[lower]) {
        report.error(keyWhere, `"${key}" belongs inside ${moves[lower]}, so it is ignored here.`);
        continue;
      }
      const guess = suggest(key, allowed);
      report.error(
        keyWhere,
        `"${key}" is not a setting the page knows, so it is ignored.` +
          (guess ? ` Did you mean "${guess}"?` : ` The settings here are: ${allowed.join(", ")}.`)
      );
    }
  }

  // ---------- Readers: one per kind of value ----------

  function readText(report, value, where) {
    if (value == null || value === "") return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    report.error(where, `should be text in quotes, but it is ${describe(value)}, so it is hidden.`);
    return "";
  }

  function readLink(report, value, where) {
    const raw = readText(report, value, where);
    if (!raw) return "";
    const href = safeHref(raw);
    if (!href) {
      report.error(
        where,
        `"${clip(raw)}" is not a usable link, so it is hidden. Use a full address that starts with https://, or a file path such as assets/file.pdf.`,
        { value: raw }
      );
      return "";
    }
    if (!SCHEME.test(href) && BARE_DOMAIN.test(href)) {
      const fixed = safeHref(`https://${href}`);
      if (fixed) {
        report.warn(where, `"${clip(raw)}" is missing https:// at the start. The page adds it for now; add it in settings.js too.`, {
          value: raw,
        });
        return fixed;
      }
    }
    if (/^http:/i.test(href)) {
      report.warn(where, `starts with http://. Use https:// so browsers don't warn visitors the page is "not secure".`, { value: raw });
    }
    return href;
  }

  // A list of plain text items, such as tags. A single text value is
  // accepted as a one-item list.
  function readStrings(report, value, where) {
    if (value == null || value === "") return [];
    if (typeof value === "string") {
      report.warn(where, `should be a list in [ ], like ["One", "Two"]. Showing it as one item.`, { value });
      return value.trim() ? [value.trim()] : [];
    }
    if (!Array.isArray(value)) {
      report.error(where, `should be a list in [ ], but it is ${describe(value)}, so it is hidden.`);
      return [];
    }
    return value.map((item, index) => readText(report, item, at(where, index))).filter(Boolean);
  }

  // A list of { } items. A single { } item is accepted as a one-item list.
  function readList(report, value, where, readItem) {
    if (value == null || value === "") return [];
    let items = value;
    if (!Array.isArray(value)) {
      if (!isPlainObject(value)) {
        report.error(where, `should be a list in [ ], but it is ${describe(value)}, so it is hidden.`);
        return [];
      }
      report.warn(where, "should be a list in [ ], with each item in { }. Showing the one item it has.");
      items = [value];
    }
    const out = [];
    items.forEach((item, index) => {
      const itemWhere = at(where, index);
      if (!isPlainObject(item)) {
        report.error(itemWhere, `should be a group in { }, but it is ${describe(item)}, so it is hidden.`, {
          value: typeof item === "string" ? item : undefined,
        });
        return;
      }
      const result = readItem(item, itemWhere);
      if (result) out.push(result);
    });
    return out;
  }

  // An item with nothing filled in is just hidden (a warning); an item with
  // some content but missing the field that makes it showable is an error,
  // because something the owner wrote is not on the page.
  function hiddenItem(report, where, hasContent, missing) {
    if (hasContent) report.error(where, `has no ${missing}, so it is hidden.`);
    else report.warn(where, "is empty, so it is hidden.");
    return null;
  }

  function readParagraphs(report, value, where) {
    if (typeof value === "string") {
      report.warn(where, 'should be a list of paragraphs in [ ], like ["First.", "Second."]. Showing it as one paragraph.');
      return value.trim() ? [value.trim()] : [];
    }
    return readStrings(report, value, where);
  }

  function readSkills(report, value, where) {
    if (value == null || value === "") return [];
    if (!Array.isArray(value)) {
      report.error(where, `should be a list in [ ], but it is ${describe(value)}, so it is hidden.`);
      return [];
    }
    if (!value.some(isPlainObject)) {
      const items = readStrings(report, value, where);
      return items.length ? [{ group: "", items }] : [];
    }
    const loose = value.filter((item) => !isPlainObject(item));
    if (loose.length) {
      const names = loose.map((item) => `"${clip(text(item) || describe(item), 30)}"`).join(", ");
      report.error(
        where,
        `mixes plain items with groups, so ${names} ${loose.length === 1 ? "is" : "are"} hidden. Move ${
          loose.length === 1 ? "it" : "them"
        } into a group's items list.`
      );
    }
    const groups = [];
    value.forEach((item, index) => {
      if (!isPlainObject(item)) return;
      const itemWhere = named(at(where, index), itemTitle(item));
      checkKeys(report, item, ["group", "items"], itemWhere);
      const group = readText(report, item.group, at(itemWhere, "group"));
      const items = readStrings(report, item.items, at(itemWhere, "items"));
      // Documented in settings.js: a group with an empty items list hides.
      if (items.length) groups.push({ group, items });
    });
    return groups;
  }

  function readJob(report, item, where0) {
    const where = named(where0, itemTitle(item));
    checkKeys(report, item, ["dates", "role", "company", "summary"], where);
    const dates = readText(report, item.dates, at(where, "dates"));
    const job = {
      dates,
      // "2020 – Now" style ranges mark the job held today.
      current: /\b(now|present|current)\b/i.test(dates),
      role: readText(report, item.role, at(where, "role")),
      company: readText(report, item.company, at(where, "company")),
      summary: readText(report, item.summary, at(where, "summary")),
    };
    if (!job.role && !job.company && !job.summary) return hiddenItem(report, where, Boolean(dates), "role, company or summary");
    return job;
  }

  function readCert(report, item, where0) {
    const where = named(where0, itemTitle(item));
    checkKeys(report, item, ["name", "issuer", "completed", "link"], where);
    const cert = {
      name: readText(report, item.name, at(where, "name")),
      issuer: readText(report, item.issuer, at(where, "issuer")),
      completed: readText(report, item.completed, at(where, "completed")),
      link: readLink(report, item.link, at(where, "link")),
    };
    if (!cert.name) return hiddenItem(report, where, Boolean(cert.issuer || cert.completed || cert.link), "name");
    return cert;
  }

  function readSchool(report, item, where0) {
    const where = named(where0, itemTitle(item));
    checkKeys(report, item, ["name", "school", "year"], where);
    const name = readText(report, item.name, at(where, "name"));
    const school = readText(report, item.school, at(where, "school"));
    const year = readText(report, item.year, at(where, "year"));
    if (!name) return hiddenItem(report, where, Boolean(school || year), "name");
    return { name, meta: [school, year].filter(Boolean).join(" · ") };
  }

  function readProject(report, item, where0) {
    const where = named(where0, itemTitle(item));
    checkKeys(report, item, ["name", "summary", "link", "tags"], where);
    const project = {
      name: readText(report, item.name, at(where, "name")),
      summary: readText(report, item.summary, at(where, "summary")),
      link: readLink(report, item.link, at(where, "link")),
      tags: readStrings(report, item.tags, at(where, "tags")),
    };
    if (!project.name && !project.summary) {
      return hiddenItem(report, where, Boolean(project.link || project.tags.length), "name or summary");
    }
    return project;
  }

  const WEB3FORMS_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function readProfileLink(report, value, where, site) {
    const href = readLink(report, value, where);
    if (href && isExternal(href)) {
      const host = hostOf(href);
      if (host !== site && !host.endsWith(`.${site}`)) {
        report.warn(where, `points to ${host || "another site"}, not ${site}.`, { value: text(value) });
      }
    }
    return href;
  }

  function readContact(report, value, where) {
    const contact = { formKey: "", linkedin: "", github: "", resume: "" };
    if (value == null || value === "") return contact;
    if (!isPlainObject(value)) {
      report.error(where, `should be a group in { }, but it is ${describe(value)}, so it is hidden.`);
      return contact;
    }
    checkKeys(report, value, Object.keys(contact), where);
    contact.formKey = readText(report, value.formKey, at(where, "formKey"));
    if (contact.formKey && !WEB3FORMS_KEY.test(contact.formKey)) {
      report.error(
        at(where, "formKey"),
        "doesn't look like a Web3Forms access key (those look like 0a1b2c3d-4e5f-6a7b-8c9d-0e1f2a3b4c5d), so messages would fail to send.",
        { value: contact.formKey }
      );
    }
    contact.linkedin = readProfileLink(report, value.linkedin, at(where, "linkedin"), "linkedin.com");
    contact.github = readProfileLink(report, value.github, at(where, "github"), "github.com");
    contact.resume = readLink(report, value.resume, at(where, "resume"));
    return contact;
  }

  function readTabLabels(report, value, where) {
    const labels = {};
    const given = isPlainObject(value) ? value : {};
    if (value != null && value !== "" && !isPlainObject(value)) {
      report.error(where, `should be a group in { }, but it is ${describe(value)}, so the default tab names are used.`);
    } else if (isPlainObject(value)) {
      checkKeys(
        report,
        value,
        TABS.map((tab) => tab.id),
        where
      );
    }
    for (const tab of TABS) labels[tab.id] = readText(report, given[tab.id], at(where, tab.id)) || tab.label;
    return labels;
  }

  function readAccent(report, value, where) {
    const color = readText(report, value, where);
    if (!color) return "";
    if (!HEX.test(color)) {
      report.warn(where, `"${clip(color)}" is not a color like #7dd3fc, so the default is used.`, { value: color });
      return "";
    }
    if (luminance(color) < 0.3) {
      report.warn(where, `${color} is dark, so the focus outline will be hard to see on the black card. Use a light color.`, {
        value: color,
      });
    }
    return color;
  }

  // ---------- Private details ----------

  const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/i;
  // A US-style number (555-123-4567, (555) 123 4567, +1 555.123.4567). Not
  // just "ten digits", so year ranges like 2019-2021 2022 never match.
  const PHONE = /(?:^|\D)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/;

  // The site never shows an email address or phone number. This walks every
  // text value (except the form key) and flags anything that looks like one.
  function scanPrivate(report, value, where, depth = 0) {
    if (depth > 8) return;
    if (typeof value === "string") {
      if (EMAIL.test(value)) {
        report.error(where, "contains an email address. The site keeps addresses out of its code on purpose; messages arrive through the contact form.", {
          value,
        });
      } else if (PHONE.test(value)) {
        report.warn(where, "looks like it contains a phone number. Phone numbers stay off the site on purpose.", { value });
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        const itemWhere = at(where, index);
        scanPrivate(report, item, isPlainObject(item) ? named(itemWhere, itemTitle(item)) : itemWhere, depth + 1);
      });
      return;
    }
    if (isPlainObject(value)) {
      for (const key of Object.keys(value)) {
        const isFormKey = where.path.length === 1 && where.path[0] === "contact" && key === "formKey";
        // Keys like "email" are already reported as unused by checkKeys.
        const isPrivateKey = Object.prototype.hasOwnProperty.call(PRIVATE_KEYS, key.toLowerCase());
        if (!isFormKey && !isPrivateKey) scanPrivate(report, value[key], at(where, key), depth + 1);
      }
    }
  }

  // ---------- Settings -> page data ----------

  const TOP_KEYS = [
    "name",
    "title",
    "location",
    "photo",
    "openToWork",
    "about",
    "skills",
    "experience",
    "certifications",
    "education",
    "projects",
    "contact",
    "tabs",
    "accent",
  ];

  // Returns { model, issues }. model is everything the page shows, already
  // cleaned (text trimmed, links checked, empty items dropped). issues lists
  // each thing in settings.js that was hidden, changed or looks wrong:
  // { level: "error" | "warning", where, path, message, value? }.
  // "error": something written in settings.js is hidden or will not work.
  // "warning": it shows, but probably not the way it was meant to.
  function normalizeSettings(raw) {
    const report = createReport();
    const settings = isPlainObject(raw) ? raw : {};
    if (!isPlainObject(raw)) {
      report.error(ROOT, `SETTINGS should be a group in { }, but it is ${describe(raw)}.`);
    } else {
      checkKeys(report, settings, TOP_KEYS, ROOT, TOP_LEVEL_MOVES);
    }
    const field = (key) => at(ROOT, key);
    const model = {
      name: readText(report, settings.name, field("name")),
      title: readText(report, settings.title, field("title")),
      location: readText(report, settings.location, field("location")),
      photo: readLink(report, settings.photo, field("photo")),
      openToWork: readText(report, settings.openToWork, field("openToWork")),
      about: readParagraphs(report, settings.about, field("about")),
      skills: readSkills(report, settings.skills, field("skills")),
      experience: readList(report, settings.experience, field("experience"), (item, where) => readJob(report, item, where)),
      certifications: readList(report, settings.certifications, field("certifications"), (item, where) =>
        readCert(report, item, where)
      ),
      education: readList(report, settings.education, field("education"), (item, where) => readSchool(report, item, where)),
      projects: readList(report, settings.projects, field("projects"), (item, where) => readProject(report, item, where)),
      contact: readContact(report, settings.contact, field("contact")),
      tabLabels: readTabLabels(report, settings.tabs, field("tabs")),
      accent: readAccent(report, settings.accent, field("accent")),
    };
    scanPrivate(report, settings, ROOT);
    if (isPlainObject(raw) && !visibleTabs(model).length) {
      report.warn(ROOT, "Every section is empty, so the page has nothing to show yet.");
    }
    return { model, issues: report.issues };
  }

  // The tabs that have something to show, numbered 01, 02, … in order.
  function visibleTabs(model) {
    const contact = model.contact || {};
    const ready = {
      about: model.about.length > 0 || model.skills.length > 0 || model.education.length > 0,
      experience: model.experience.length > 0,
      certifications: model.certifications.length > 0,
      projects: model.projects.length > 0,
      contact: Boolean(model.location || contact.formKey || contact.linkedin || contact.github || contact.resume),
    };
    return TABS.filter((tab) => ready[tab.id]).map((tab, index) => ({
      id: tab.id,
      hash: tab.hash,
      label: (model.tabLabels && model.tabLabels[tab.id]) || tab.label,
      number: String(index + 1).padStart(2, "0"),
    }));
  }

  // schema.org Person for search engines, from the same data as the page.
  // pageUrl is the page's address (location.href). Never includes an email
  // address, and never throws: a part that can't be built is left out.
  function personJsonLd(model, pageUrl) {
    let page = null;
    try {
      page = new URL(pageUrl);
      page.hash = "";
      page.search = "";
    } catch {
      page = null;
    }
    const absolute = (href) => {
      if (!page) return undefined;
      try {
        return new URL(href, page).href;
      } catch {
        return undefined;
      }
    };
    const skills = model.skills.flatMap((group) => group.items);
    return {
      "@context": "https://schema.org",
      "@type": "Person",
      name: model.name || undefined,
      description: model.title || undefined,
      url: page ? page.href : undefined,
      image: model.photo ? absolute(model.photo) : undefined,
      homeLocation: model.location ? { "@type": "Place", name: model.location } : undefined,
      sameAs: [model.contact.github, model.contact.linkedin].filter(isExternal),
      knowsAbout: skills.length ? skills : undefined,
    };
  }

  return Object.freeze({
    TABS,
    tabFromHash,
    text,
    safeHref,
    isExternal,
    handle,
    initials,
    normalizeSettings,
    visibleTabs,
    personJsonLd,
    formatIssue,
  });
});

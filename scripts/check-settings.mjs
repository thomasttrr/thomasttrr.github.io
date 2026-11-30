// Settings check: reads settings.js the way the page does and lists every
// problem with its line number, before anything goes live.
//
//   npm run check:settings            readable list, exit 1 on errors
//   node scripts/check-settings.mjs --github   GitHub Actions annotations
//
// The rules themselves live in core.js, so this check and the page always
// agree on what is wrong.
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";
import * as espree from "espree";

const require = createRequire(import.meta.url);
const core = require("../core.js");

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// The { } written after "const SETTINGS =".
function settingsNode(ast) {
  for (const statement of ast.body) {
    if (statement.type !== "VariableDeclaration") continue;
    for (const declaration of statement.declarations) {
      if (declaration.id.type === "Identifier" && declaration.id.name === "SETTINGS" && declaration.init) return declaration.init;
    }
  }
  return null;
}

function keyName(property) {
  if (property.type !== "Property" || property.computed) return null;
  if (property.key.type === "Identifier") return property.key.name;
  if (property.key.type === "Literal") return String(property.key.value);
  return null;
}

// The line and column of the deepest part of path that exists in the file.
export function locate(node, path) {
  if (!node) return { line: 1, column: 1 };
  let best = node;
  let current = node;
  for (const key of path) {
    let next = null;
    if (current && current.type === "ObjectExpression") {
      const property = current.properties.find((item) => keyName(item) === String(key));
      if (property) {
        best = property;
        next = property.value;
      }
    } else if (current && current.type === "ArrayExpression" && typeof key === "number" && current.elements[key]) {
      best = current.elements[key];
      next = best;
    }
    if (!next) break;
    current = next;
  }
  return { line: best.loc.start.line, column: best.loc.start.column + 1 };
}

function isOnSite(href) {
  return Boolean(href) && !core.isExternal(href) && !/^mailto:/i.test(href) && !href.startsWith("#");
}

// Relative links must point at a file in the repository.
function missingFiles(model, root) {
  const links = [
    [["photo"], model.photo],
    [["contact", "resume"], model.contact.resume],
  ];
  model.certifications.forEach((cert, index) => links.push([["certifications", index, "link"], cert.link]));
  model.projects.forEach((project, index) => links.push([["projects", index, "link"], project.link]));
  const issues = [];
  for (const [path, href] of links) {
    if (!isOnSite(href)) continue;
    let file = href.replace(/[?#].*$/, "");
    try {
      file = decodeURIComponent(file);
    } catch {
      // keep it as written
    }
    if (file.endsWith("/")) file += "index.html";
    const full = resolve(root, file.replace(/^\/+/, ""));
    if (!full.startsWith(root + sep) || !existsSync(full)) {
      issues.push({ level: "error", path, where: path.join(" → "), message: `points to ${href}, which isn't in the site's files, so the link would be broken.` });
    }
  }
  return issues;
}

// Returns a list of { level, line, column, where, message }.
export function checkSource(source, { root = ROOT, file = "settings.js" } = {}) {
  let ast;
  try {
    ast = espree.parse(source, { ecmaVersion: "latest", sourceType: "script", loc: true });
  } catch (error) {
    return [
      {
        level: "error",
        line: error.lineNumber || 1,
        column: error.column || 1,
        where: file,
        message: `can't be read here (${error.message}). This is usually a missing comma, quote or bracket at or just before this spot.`,
      },
    ];
  }
  let raw;
  try {
    raw = vm.runInNewContext(`${source}\n;typeof SETTINGS === "undefined" ? undefined : SETTINGS`, {}, { filename: file, timeout: 1000 });
  } catch (error) {
    const spot = new RegExp(`${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:(\\d+)(?::(\\d+))?`).exec(String(error.stack));
    const unquoted = /^(\S+) is not defined$/.exec(error.message || "");
    return [
      {
        level: "error",
        line: spot ? Number(spot[1]) : 1,
        column: spot && spot[2] ? Number(spot[2]) : 1,
        where: file,
        message: unquoted
          ? `${unquoted[1]} needs quotes around it, like "${unquoted[1]}…". Text values always go in quotes.`
          : `stops with an error: ${error.message}`,
      },
    ];
  }
  const node = settingsNode(ast);
  const { model, issues } = core.normalizeSettings(raw);
  return [...issues, ...missingFiles(model, root)].map((issue) => ({
    level: issue.level,
    ...locate(node, issue.path),
    where: issue.where,
    message: issue.message,
  }));
}

function escapeAnnotation(text) {
  return String(text).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export function formatProblems(problems, { github = false, file = "settings.js" } = {}) {
  if (github) {
    return problems.map(
      (problem) => `::${problem.level === "error" ? "error" : "warning"} file=${file},line=${problem.line},col=${problem.column}::${escapeAnnotation(`${problem.where}: ${problem.message}`)}`
    );
  }
  return problems.map((problem) => `${file}:${problem.line}:${problem.column}  ${problem.level.padEnd(7)}  ${problem.where}: ${problem.message}`);
}

function main(argv) {
  const github = argv.includes("--github") || process.env.GITHUB_ACTIONS === "true";
  const fileArg = argv.find((arg) => !arg.startsWith("--"));
  const path = resolve(ROOT, fileArg || "settings.js");
  const problems = checkSource(readFileSync(path, "utf8"), { root: dirname(path) });
  for (const line of formatProblems(problems, { github })) console.log(line);
  const errors = problems.filter((problem) => problem.level === "error").length;
  const warnings = problems.length - errors;
  console.log(problems.length ? `settings.js: ${errors} error(s), ${warnings} warning(s).` : "settings.js: no problems found.");
  return errors ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}

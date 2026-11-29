# Development

The site is static: `index.html`, `settings.js`, `core.js`, `app.js`,
`styles.css`, `favicon.svg` and `assets/`. There is no build step, so
whatever is on `main` is what GitHub Pages serves. Everything below is
developer tooling, kept out of the published site by `_config.yml`.

## Setup

Node 22 or newer.

```sh
npm install
npx playwright install chromium webkit   # once, for the browser tests
```

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run serve` | Serves the site at http://127.0.0.1:4173 |
| `npm run check:settings` | Lists problems in `settings.js` with line numbers |
| `npm run lint` | ESLint over the site scripts and tooling |
| `npm run test:unit` | Node tests for `core.js`, the settings check and the server |
| `npm run test:e2e` | Playwright tests in Chromium and WebKit |
| `npm test` | All of the above, in that order |

On the page, add `?check` to the address to see the same settings check.
On `localhost` the panel appears by itself whenever something is wrong.

## How the code fits together

- **`settings.js`** — the owner's content: one `const SETTINGS = { … }`.
- **`core.js`** — `PortfolioCore.normalizeSettings(SETTINGS)` returns
  `{ model, issues }`: the cleaned data the page draws, and a list of
  problems (`error` = hidden or broken, `warning` = shows but looks off).
  It never touches the page, so the browser, the CLI and the tests share
  the same rules. Links go through `safeHref` (https, http, mailto and
  on-site paths only).
- **`app.js`** — builds the card from `model` and runs the layout and
  motion. `styles.css` owns the breakpoints and tells the script which
  layout is on screen through the `--layout` custom property
  (`split`, `card` or `flow`).
- **`index.html`** — a small inline script records script errors and
  load failures, so a broken `settings.js` shows the line number instead
  of a blank page.

## Tests never send real messages

Every browser test replaces the Web3Forms endpoint with a stub (see
`tests/e2e/fixtures.mjs`). Keep it that way: a test that reaches the
real service would email the owner.

## CI

`.github/workflows/ci.yml` runs `npm test`'s steps on every push and
pull request. Problems in `settings.js` appear as notes on the right
lines of the pull request.

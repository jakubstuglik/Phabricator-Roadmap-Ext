# AGENTS.md

Guidelines for AI agents and contributors working in `Phabricator-Roadmap-Ext`.

## Git & Commits

- Use **Conventional Commits** for every commit message:
  - `feat:` new user-facing capability
  - `fix:` bug fix
  - `refactor:` internal restructuring without behavior change
  - `test:` adding or updating automated tests
  - `docs:` documentation, README, or ADR updates
  - `chore:` tooling, Docker, or maintenance
  - Optional scopes are encouraged when helpful, e.g. `feat(board):`, `fix(conduit):`, `test(e2e):`.
- **Never commit or push** unless explicitly asked by the user.
- **Never commit** `params.json`, anything under `out/`, or anything under `dist/` (they may contain Phabricator Conduit API tokens or release build archives).

## Documentation, Changelog & ADRs

- Keep [README.md](README.md) up to date whenever user-facing behavior, trigger syntax, context menus, defaults, or install steps change.
- Keep [CHANGELOG.md](CHANGELOG.md) up to date under `[Unreleased]` for every user-facing feature or fix.
- Keep [docs/adr/](docs/adr/) up to date: update an existing ADR or add a new numbered ADR (`0004-...md`) whenever making architectural, data-model, or board-interaction decisions.

## Dual Runtime Parity (PHP Extension + Chrome Extension)

This repository ships **two** first-class installation targets that must always stay in feature and behavior lockstep:
1. **Phabricator server extension** (`extension/`, `lib/`, `bin/`) — drop-in PHP 5.6 extension for stock Phabricator.
2. **Chrome / Chromium extension** (`chrome-extension/`) — Manifest V3 client-side extension talking directly to Phabricator's Conduit API with zero server-side installation.

Rules for keeping them in sync:
- **Single board UI:** `lib/roadmap.js` and `lib/roadmap.css` are the sole source of truth for the board UI. Never fork UI code inside `chrome-extension/vendor/`. Whenever `lib/roadmap.js` or `lib/roadmap.css` changes, run:
  ```powershell
  python scripts/package.py --sync
  ```
  `tests/run.py` automatically enforces `python scripts/package.py --check`.
- **Graph & pattern parity:** Whenever trigger-line syntax, release-pattern matching, priority mapping, `LOCKED` handling, or external-parent preservation changes in `lib/Roadmap.php` / `extension/RoadmapGraph.php` / `bin/roadmap.php`, apply the matching change to `chrome-extension/conduit_graph.js` and keep `tests/php_unit.php` and `tests/js_unit.js` aligned.
- **Keep `chrome-extension/manifest.json` version in sync** with release tags and [CHANGELOG.md](CHANGELOG.md).

## Target Platform & Architectural Constraints

- **PHP 5.6.40 strict compatibility** across `extension/`, `lib/`, `bin/`, and `tests/`.
  - Do not use PHP 7+ syntax (`??`, scalar type hints, return types, spaceship `<=>`, etc.).
  - Watch PHP 5.6 runtime quirks (for example, `substr($s, strlen($s))` returns `false`, not `''`).
- **Stock Phabricator (2021-03-12, `e7d3bae2`), not Phorge.**
  - Zero database migrations and zero edits to core Phabricator files.
  - Everything runs as drop-in extension files under `src/extensions/` plus `lib/`.
- **No browser dialogs (`prompt`, `alert`, `confirm`).**
  - Inside Phabricator, open native Phabricator dialogs (`JX.Workflow` / `ManiphestEditEngine`).
  - In standalone `--edit` HTML, use styled in-board modals (`.rm-modal`) or open Phabricator's native pages.
- **Preserve the view-only export boundary.**
  - Keep all editing logic in `lib/roadmap.js` wrapped in `//<edit>` ... `//</edit>` blocks so view-only exports (`roadmap_js_source(false)`) strip all edit code cleanly with zero syntax errors and never embed Conduit tokens.

## Security & Data Safety

- Always enforce CSRF validation (`$request->validateCSRF()`) on mutating PHP endpoints.
- Keep `X-Frame-Options: SAMEORIGIN` and `Content-Security-Policy: frame-ancestors 'self'` on embedded views.
- When reparenting tasks on a roadmap, preserve parent edges that belong to external tasks/epics outside the current roadmap.
- Never send both `projects.remove` and `projects.add` for the same release PHID in a single Conduit `maniphest.edit` call.
- Never hardcode local `Host:` headers or dev URLs in `bin/roadmap.php` or `extension/`.

## Testing & Verification

- Run the full test suite before finishing changes:
  ```powershell
  python tests/run.py
  ```
  This checks PHP 5.6 syntax (`php -l`), JS syntax (full and view-only stripped), shared vendor sync (`scripts/package.py --check`), PHP unit tests (`tests/php_unit.php`), JS unit tests (`tests/js_unit.js`), live local Phabricator integration tests (`tests/phab_integration.php`), headless Playwright E2E tests (`tests/e2e_board.py`), and headless Manifest V3 Chrome extension E2E tests (`tests/e2e_chrome_ext.py`).
- **Local demo instance only:** Run integration and E2E tests exclusively against the local Docker demo (`phab-roadmap-phabricator-1`, `http://phabricator.localtest.me:8088/`), never against an external or company Phabricator instance. Clean up any temporary test tasks created in the local DB.
- **Zero desktop interference:** Run browser tests headless (`headless=True`; for MV3 Chrome extension tests, use Playwright `channel="chromium", headless=True`). If a visible window is ever required on Windows, run it on a separate Windows Virtual Desktop (note: full-screen screenshot capture fails on a Windows Virtual Desktop, so capture a near-fullscreen region instead).
- When frontend or CLI export code changes and manual HTML testing is needed, regenerate both `out/roadmap.html` (view-only) and `out/roadmap-edit.html` (`--edit`) against `T34`.
- To build release packages locally (`dist/phabricator-roadmap-ext-vX.Y.Z.zip` and `dist/phabricator-roadmap-chrome-vX.Y.Z.zip`), run `python scripts/package.py --version X.Y.Z`.

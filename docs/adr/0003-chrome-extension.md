# ADR 0003: Chrome/Chromium Extension (Zero-Server Client Mode)

## Status

Accepted

## Context

Installing a server-side PHP extension on a company Phabricator instance requires admin approval and deployment access. Users still need the full live interactive roadmap embedded directly inside Maniphest task pages — including live `F5` reloads, drag-and-drop reparenting, release-tag management, capacity/days updates, and task creation — even on an unmodified stock Phabricator where the PHP extension is not installed.

Standalone `--edit` HTML files opened via `file://` cannot fetch fresh graph data from stock Phabricator because Phabricator's `/api/*` (Conduit) endpoints send no CORS headers (`Access-Control-Allow-Origin`).

## Decision

- Ship a **Manifest V3 Chrome/Chromium extension** under `chrome-extension/` alongside the PHP server extension, built on a **single shared board UI**:
  - `lib/roadmap.js` and `lib/roadmap.css` remain the sole source of truth and are synced verbatim into `chrome-extension/vendor/` via `scripts/package.py --sync` (enforced by `scripts/package.py --check` in `tests/run.py`).
  - `lib/roadmap.js` adds `DATA.mode === "extension"` (inside `//<edit>` blocks so view-only HTML exports remain untouched), talking to `window.__rmExtensionBridge` for live Conduit mutations, user lookups, and host-page `Enlarge` / `F11` fullscreen messaging.
- **Zero local PHP / zero local server:** `chrome-extension/conduit_graph.js` implements a pure-JS Conduit BFS graph crawler, trigger-line parser, release-pattern matcher, and mutation layer (including external-parent preservation via `edge.search`) running directly inside the MV3 background service worker (`background.js`), where `host_permissions` bypasses CORS cleanly and keeps Conduit API tokens strictly in `chrome.storage.local` (never exposed into board DOM).
- **Multiple URL profiles & multiple release patterns per URL:** `options.html` supports configuring any number of Phabricator base URLs, each with its own Conduit API token (verifiable via `user.whoami`), custom days field, and list of release tag patterns (e.g. `2.#`, `Sprint-*`). When crawling a task tree, `pickReleasePattern()` checks explicit trigger/popup overrides first, then the pattern matching the root task's tags, then the pattern matching the most tasks in the tree.
- **Per-task "Render roadmap" toggle & automatic server-extension coexistence:**
  - `content.js` automatically steps aside if the server-side PHP extension already rendered `iframe.roadmap-frame`.
  - `popup.html` provides a per-task **"Render roadmap"** switch (stored per origin + task ID in `chrome.storage.local`) so users can render any epic inline without adding `RoadmapPhabricatorRender` to company task descriptions, plus a per-task release-pattern override and live Refresh button.
- **Phabricator-styled in-board Create Task / Subtask dialog:** Without `/roadmap/dialog/create/`, `lib/roadmap.js` renders a Phabricator-styled modal (`openExtensionCreateModal`) fed by Conduit `user.search` and `DATA.releases`, creating tasks via Conduit `maniphest.edit` and unfolding/flashing the newly created card immediately.
- **Automated testing & dual release packaging:**
  - `tests/js_unit.js` verifies pure-JS graph/pattern parity with PHP unit tests.
  - `tests/e2e_chrome_ext.py` runs real headless MV3 Playwright tests (`channel="chromium", headless=True` with `--load-extension`) against the local Docker Phabricator demo.
  - `scripts/package.py` and `.github/workflows/release.yml` package both `phabricator-roadmap-ext-vX.Y.Z.zip` and `phabricator-roadmap-chrome-vX.Y.Z.zip` on release tags.

## Consequences

- Contributors must keep `lib/Roadmap.php` / `extension/RoadmapGraph.php` and `chrome-extension/conduit_graph.js` in lockstep (codified in `AGENTS.md`).
- Users can adopt the roadmap immediately on any stock Phabricator via Chrome with zero server changes, and seamlessly transition to the server-side PHP extension later without conflicts.

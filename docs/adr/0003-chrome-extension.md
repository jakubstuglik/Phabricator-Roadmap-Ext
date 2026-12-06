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
- **Per-task "Render roadmap" toggle, Roadmap Tags & automatic server-extension coexistence:**
  - `content.js` automatically steps aside if the server-side PHP extension already rendered `iframe.roadmap-frame`.
  - `popup.html` provides a per-task **"Render roadmap"** switch (stored per origin + task ID in `chrome.storage.local`) so users can render any epic inline without adding `RoadmapPhabricatorRender` to company task descriptions, plus a per-task release-pattern override and live Refresh button.
  - Both runtimes support **Roadmap Tags** (`roadmapTags` in Chrome profiles and `roadmap.roadmap-tags` in Phabricator server config via `RoadmapTagTaskField extends ManiphestCustomField`) so tasks tagged with a configured project tag auto-render inline and receive the `ROADMAP` badge with zero description edits.
  - Profiles configure what **Mark as Roadmap** / **+ New Roadmap** does (`pin` locally in Chrome [default], `tag` via Phabricator projects, or `trigger` description line) with symmetric **Unmark Roadmap** support for pins and tags.
- **Stock-Phabricator Fallbacks (Zero Custom Fields Required):**
  - When no `fibonacci` custom field is present on tasks, `conduit_graph.js` automatically falls back to Phabricator's built-in Maniphest `points` field (`daysLabel = "Points"`, `daysUnit = "pts"`).
  - When no project custom capacity field (`custom.roadmap.capacity`) exists on the server, release capacity budgets are persisted locally in `chrome.storage.local` (`localCapacities`) with a `local` indicator badge so capacity bars, overload alerts, and the Workload drawer work on unmodified Phabricator instances.
- **Project Overview, Bookmarkable `#roadmap` URLs, Export/Import & Server Migration:**
  - `content.js` and `popup.js` match both `/project/board/<id>/` and `/project/view/<id>/`, and honor `#roadmap` URL hashes on task, workboard, and project overview URLs without mutating saved pin state.
  - `options.html` provides token-free **Export / Import Settings (JSON)** and a **Migrate Local Chrome Settings to Phabricator Server** tool generating `./bin/config set` commands plus 1-click Conduit batch transfers for pinned tasks (to Roadmap Tags or triggers) and local release capacities.
- **Phabricator-styled in-board Create Task / Subtask dialog:** Without `/roadmap/dialog/create/`, `lib/roadmap.js` renders a Phabricator-styled modal (`openExtensionCreateModal`) fed by Conduit `user.search` and `DATA.releases`, creating tasks via Conduit `maniphest.edit` and unfolding/flashing the newly created card immediately.
- **Automated testing & dual release packaging:**
  - `tests/js_unit.js` verifies pure-JS graph/pattern parity with PHP unit tests.
  - `tests/e2e_chrome_ext.py` runs real headless MV3 Playwright tests (`channel="chromium", headless=True` with `--load-extension`) against the local Docker Phabricator demo.
  - `scripts/package.py` and `.github/workflows/release.yml` package both `phabricator-roadmap-ext-vX.Y.Z.zip` and `phabricator-roadmap-chrome-vX.Y.Z.zip` on release tags.

## Consequences

- Contributors must keep `lib/Roadmap.php` / `extension/RoadmapGraph.php` and `chrome-extension/conduit_graph.js` in lockstep (codified in `AGENTS.md`).
- Users can adopt the roadmap immediately on any stock Phabricator via Chrome with zero server changes, and seamlessly transition to the server-side PHP extension later without conflicts.

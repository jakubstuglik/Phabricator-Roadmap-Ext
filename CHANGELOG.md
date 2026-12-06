# Changelog

All notable changes to `Phabricator-Roadmap-Ext` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.5.0] - 2026-12-06

### Added
- **Tag-Triggered Inline Roadmap Rendering in Phabricator Server Extension (`extension/RoadmapTagTaskField.php`):**
  - Drop-in zero-storage `ManiphestCustomField` that automatically renders an inline Roadmap board on `/T<id>` (hiding stock Related Objects and folding minor timeline history) whenever a task carries a project tag matching `roadmap.roadmap-tags` — with zero database migrations, zero core file edits, and zero need for `RoadmapPhabricatorRender` in task descriptions (skips rendering automatically if a description trigger is already present to avoid duplicates).
- **Full Stock-Phabricator Parity & Migration Toolkit for Chrome Extension Users:**
  - **Configurable `"Mark as Roadmap"` action + `Unmark Roadmap`:** Each Chrome extension profile can choose what **Mark as Roadmap** / **+ New Roadmap** does: **Pin locally in Chrome** (default — zero edits to Phabricator descriptions), **Add first Roadmap Tag** (shared via Phabricator project tags), or **Append `RoadmapPhabricatorRender`**. Tasks marked via local pin or Roadmap Tag also offer **Unmark Roadmap** in the context menu.
  - **Built-in Maniphest `Points` Fallback & Local Release Capacities:** When no custom `fibonacci` effort field exists on a stock Phabricator instance, the Chrome extension automatically falls back to Phabricator's built-in Maniphest **`points`** field (`Points` / `pts`, also explicitly selectable via `points` in profile Settings). When no custom project capacity field exists (`custom.roadmap.capacity`), release capacity budgets save cleanly in local Chrome storage (`local` pill badge) so capacity bars, overload alerts, and the Workload drawer work on 100% unmodified Phabricator.
  - **`/project/view/<id>/` Support & Bookmarkable `#roadmap` URL Hash:** The Chrome extension now injects **`Roadmap View`** on project overview pages (`/project/view/<id>/`) in addition to workboards, and automatically opens Roadmap View on `/project/board/<id>/#roadmap`, `/project/view/<id>/#roadmap`, and `/T<id>#roadmap` without altering saved pin preferences.
  - **Context Menu & UI Copy Parity:** Enabled **`Close as duplicate`** in Chrome extension mode (opening Phabricator's native duplicate dialog with auto-refresh on return) and generalized `+` Details panel and Create modal copy to accurately describe local pins, Roadmap Tags, or description triggers.
  - **Migrate to Phabricator Server Extension Tool & Token-Free JSON Export/Import (`options.html`):** Added a **Migrate Local Chrome Settings to Phabricator Server** section generating ready-to-paste `./bin/config set` commands plus 1-click Conduit batch transfer for locally pinned roadmap tasks (to a Roadmap Tag or `RoadmapPhabricatorRender`) and local release capacities, alongside **Export / Import Settings (JSON)** strictly excluding Conduit API tokens.

## [1.4.1] - 2026-12-06

### Added
- **Pinned-Task & Tag-Based `ROADMAP` Detection (Chrome Extension + Phabricator Server Extension):**
  - In the Chrome extension, tasks pinned ON via the toolbar popup (**Render roadmap** switch in `chrome.storage.local`) now automatically receive the blue highlight and **`ROADMAP`** badge on workboards and parent roadmaps — even without writing `RoadmapPhabricatorRender` into the task description.
  - Added optional **Roadmap Tags** configuration to both runtimes: **Roadmap Tags** field per profile in Chrome extension Settings (`options.html`, e.g. `Roadmap, Epic, Milestone-*` — also auto-renders matching tasks when opened) and site-wide `roadmap.roadmap-tags` in Phabricator Config (`RoadmapConfigOptions`). Supports case-insensitive exact names and `*`/`#`/`?` wildcards.

## [1.4.0] - 2026-12-05

### Added
- **Workboard Roadmap & PM Planning Mode (Phabricator Server Extension + Chrome Extension):**
  - View and plan any Phabricator project workboard (workflows & backlogs with 200–600+ tasks across multiple columns and owners) as an interactive release roadmap — available at `/roadmap/board/<project_id>/` (with a zero-core-edit high-contrast **`Roadmap View`** pill in Phabricator's top bar on `/project/board/<id>/` and `/project/view/<id>/`) and inline via the Chrome extension's **`Roadmap View`** toggle button and toolbar popup on `/project/board/<id>/`.
  - **Scale-safe loading:** Loads open project tasks by default (capped at 500, without crawling unbounded external subtrees — external parents/subtasks show as clickable `↗ Tnnn` links) plus a scoped **`+ Closed (N)`** popover to load closed/archived tasks for chosen release(s) and/or column(s).
  - **Smart release pattern auto-detection & Current Release picker:** Automatically detects versioned release tags (including parenthesized/spaced patterns like `REL (2.#)`), lets you switch patterns live from the header, and provides a remembered **Current Release** selector.
  - **High-scale workboard ergonomics:** Independently scrollable release columns (preserving every column's scroll position across re-renders and cross-release breadcrumb jumps), color-coded workboard column badges and filter pills (`All columns`, `Incoming`, `Backlog`, `Sprint`, etc.), `No release` triage sorting (`Priority`, `Workboard column`, `Unassigned first`, `Newest`), progressive 50-branch initial render cap (`Show 50 more` / `All`), **Tag** dropdown, **Needs Triage** / **Unassigned** / **Roadmaps** chips (hiding non-matching branches cleanly in workboard mode), and an accurate board completion bar reflecting closed tasks even when archived cards are unloaded.
  - **`+ New Roadmap` modal & `Set column`:** Create new roadmap epics or tasks directly on the workboard with release, column, owner, priority, effort, and `Mark as Roadmap` pre-wired; move cards between workboard columns via a 2-click inline popover on the card's column badge or the task context menu.
- **New Shared PM Actions (both Workboard & Single-Task Roadmap modes):**
  - **2-click inline `Assign to…`** popover on every card's owner badge (plus **`Assign to…`** in the task context menu).
  - **Searchable `Set parent…`** picker in the task context menu (with `Showing 50 of N — click to show all` expansion) to attach a task under any roadmap/task or detach to top level (`parentId = 0` on workboards) while preserving external parents outside the board.
  - **`Mark as Roadmap`** in the task context menu (appends `RoadmapPhabricatorRender` + active release pattern to the task description).
- **200-Task Multi-User Synthetic Demo Workboard (`docker/phabricator/seed_workboard.php`):** Seeds a 100% synthetic `Core Workflow` project with 7 columns, 7 users, 6 `REL (2.#)` releases, 7 category tags, 4 nested roadmap epics, and 200 tasks for local testing.

### Fixed
- **Rapid consecutive inline edits race condition:** Added monotonic `writeSeq` response gating in `lib/roadmap.js` and serialized Conduit mutation queuing in `chrome-extension/board.js` so overlapping saves never overwrite newer optimistic edits with an earlier stale graph snapshot.
- **Chrome extension content-script matching on non-standard ports & reloaded tabs:** Stripped explicit port numbers from MV3 `registerContentScripts` match patterns and added a versioned runtime script token (`SCRIPT_TOKEN`) so toggling the extension on already-open tabs after reloading works cleanly.

## [1.3.0] - 2026-11-29

### Added
- **Live `Shift + Drag` Open-Subtree Move & Stacked Placeholder:** Dragging a task moves only that single task by default (never disconnecting subtasks from their parent), while holding **`Shift`** (either before dragging or toggled live mid-drag) moves the dragged task together with all of its **open, non-locked descendants currently in the same release** — leaving closed tasks and subtasks scheduled in other releases untouched.
  - Shows a **3-layer stacked placeholder** (`.rm-placeholder.is-subtree`), a `+N open subtasks` badge, a live blue drag hint, and smart backward-dependency preview across all three edit runtimes (Phabricator PHP API `RoadmapGraph::place(..., $with_subtasks)`, Chrome extension Conduit, and standalone `--edit` Conduit).
  - Seeded a dedicated multi-case test subtree (`Q Cache warmup` in `2.120` with open child `Q Warmup loader`, open grandchild `Q Warmup metrics`, closed child `Q Warmup spec`, and `2.130` child `Q Warmup rollout`) in `docker/phabricator/reseed.php`.

### Fixed
- **False drag warnings on closed subtasks:** `dragBackwardWarning()` now skips closed subtasks so moving a parent task to a later release after a subtask already closed in an earlier release does not trigger a false crimson drag warning.

## [1.2.1] - 2026-11-29

### Added
- **Explicit Drag-Drop Placeholder Indicators & Subtask Target Arrow:** While dragging a tile, the drop placeholder now clearly distinguishes **subtask drops** (top-left anchor dot + `Subtask of Tnnn` micro-label + curved SVG arrow from the placeholder into the bottom-middle of the highlighted target parent tile, routing cleanly through the left indentation gutter when siblings sit in between) from **top-level release drops** (top-left concentric double circle `◉` + `Top level · <release>` micro-label). Indicator, arrow, and parent highlight automatically match the placeholder border color (blue normally, crimson on backward-dependency warnings).

### Changed
- **Snappier card highlight flash:** Shortened the `.rm-flash` focus/drop highlight blink from 3 slow pulses (`2.1s`) to 2 crisp pulses (`0.9s`).

## [1.2.0] - 2026-11-29

### Added
- **1-Click "Carry Over Spillover" Action on Past Releases:** Past release bands that still contain open tasks now offer a **`↪ Move N to <current>`** pill button in the band header and a **`Move N open tasks to <current>`** release-band context menu item (backed by `RoadmapGraph::carryover()` / `action: "carryover"` in Phabricator embedded mode, Conduit batch moves in Chrome extension mode, and sequential Conduit moves in standalone `--edit` mode).
- **Owner Workload Breakdown Drawer (`Workload` / `W`):** Toggleable in-board matrix showing open task count and open Fibonacci days per owner (including `(unassigned)`) across every active release, with proportional release-capacity load bars, overload/unestimated indicators, and 1-click owner filtering directly from any row. Available in all modes including view-only snapshots.
- **Aging / Stale Task Indicator (`⏳ Nd` + `Stale` filter chip):** Exposes `dateModified` across PHP, CLI, and Chrome extension graph loaders (kept `null` for `LOCKED` tasks), flags open tasks untouched for 14+ days (`⏳ Nd`, stronger accent at 30+ days), adds a **`Stale (N)`** filter chip with auto-unfold, and displays `Last updated` inside the `+` task details panel.
- **Auto-Scroll to Matching Card on Filter Activation:** Enabling **Risks**, **Stale**, **Unestimated**, **Hot / Blocked**, or selecting an owner now smoothly scrolls both vertically and horizontally to bring the first matching card into view below the sticky column header.

### Fixed
- **Canonical Apache-2.0 `LICENSE` text:** Replaced `LICENSE` with GitHub's verbatim Apache License 2.0 text so GitHub's Licensee detector displays `Apache-2.0 license` in the repository About sidebar.

## [1.1.0] - 2026-11-29

### Added
- **Executive Roadmap Health & Risk Strip:** Top header now displays an overall completion progress bar (`done / total (%) · open days`) and a clickable `⚠ N risks` badge summarizing backward cross-release dependencies, overdue open tasks, and past-release open spillover.
- **Backward Cross-Release Dependency Detection & Drag Guardrail:** Dependency arrows pointing backwards through releases now render even across non-adjacent open columns in dashed crimson with red arrowheads, offending tiles get a `⚠ Back dep` badge, and dragging a tile into a release that would create a backward dependency warns immediately in both the placeholder and cursor-following hint.
- **Quick Filter, Instant Search & Auto-Unfold Focus Bar:** Compact filter row (`/` to search by ID/title/owner, owner dropdown, `Unestimated`, `Hot / Blocked`, and `Risks` toggle chips) that softly dims non-matching cards and automatically expands folded past-release columns and collapsed same-release parents to reveal every matching card — folding them back when cleared.
- **Subtree Progress Rollups on Parent Cards:** Parent cards show a compact mini progress bar and `done/total · openDays` rollup across their entire descendant tree, making **First level** planning actionable without unfolding every epic.
- **2-Click Inline Fibonacci Estimator Popover:** Clicking any editable task's `Nd` badge (or `+d` on unestimated cards) opens an inline Fibonacci pill picker (`—`, `1..21`) for rapid estimation without modals (backed by new `taskDays` and `capacity` actions in `RoadmapAPIController.php` for Phabricator embedded mode, alongside Conduit in Chrome extension and standalone `--edit` modes).
- **Overload & Unestimated ("Dark Matter") Band Indicators:** Over-capacity bands turn vivid crimson and show `+Xd over`; bands with unestimated open work show a clickable `N unest.` pill.
- **Hover Dependency Blast-Radius Spotlight, Compact Density Mode, `+ Add task` Column Footer & Keyboard Shortcuts (`?`):** Hovering any card highlights its connected cross-release dependency wires and linked cards; `Compact` (`C`) increases board density; open columns include a discoverable `+ Add task` footer button; `?` opens a shortcut cheat-sheet.

### Fixed
- **Fresh Docker demo seeding (`docker-compose.yml`, `docker/phabricator/demo.php`, `reseed.php`):** Fixed Phabricator container healthcheck `Host:` header, task creation order in `demo.php`, string config quoting for `roadmap.release-pattern`, and idempotent multi-match cleanup in `reseed.php` so `docker compose down -v && docker compose up -d` + seeding works cleanly from an empty database.

## [1.0.0] - 2026-11-29

### Added
- **Phabricator Server Extension (`extension/`, `lib/`):**
  - Zero-schema, zero-core-edit Maniphest Remarkup trigger (`RoadmapPhabricatorRender`) with simple release wildcard patterns (`releases:2.#`, `releases:Sprint-*`, comma lists, quoted spaces, legacy `/regex/`), site-wide config options (`roadmap.release-pattern` defaulting to `Sprint-*`, `roadmap.days-field`), and pure `markupText()` safe under `markup_cache` and live Edit Previews.
  - Release bands with past/current/future color coding, open-task counters, capacity progress bars, priority rails, assignee labels, `LOCKED` tiles for restricted tasks, cross-release breadcrumb chains, and curved dependency arrows.
  - Fresh-load defaults: **First level** nesting, past releases folded into 40px rails, and **Open only** enabled across all release bands.
  - Full interactive editing: drag-and-drop across releases and onto tiles (with `36px` indented subtask placeholder + nesting guide line, flush-left top-level between-tile drops, external-parent preservation, unfold-to-dropped-tile, and cursor-following `Right-click, Ctrl, or Esc to cancel` hint).
  - Context-scoped menus for task tiles and release bands opening native Phabricator `JX.Workflow` dialogs (`Add task`, `Add subtask`, `Set Fibonacci days`, `Close as duplicate`), inline `Set release`, and `Edit task` with fold-preserving reload.
  - In-place **Enlarge** overlay and **F11** browser fullscreen mode keeping native Phabricator dialogs visible on top (`z-index: 9` < `10–21`).
  - Automatic hiding of the stock Related Objects task graph and collapsible folding of non-comment timeline history (`▸ Show N history updates`) on roadmap task pages.
- **Standalone HTML Export (`bin/roadmap.php`):**
  - Self-contained offline **view-only** HTML snapshots (stripping all `//<edit>` blocks and tokens, labeled `Static · Generated YYYY-MM-DD HH:MM` in `<title>` and header) and `--edit` HTML snapshots via Conduit.
- **Chrome / Chromium Extension (`chrome-extension/`, Manifest V3):**
  - Live client-side roadmap embedding directly inside stock Phabricator task pages via the Conduit API — zero server-side Phabricator installation required.
  - Reuses the exact shared board UI (`lib/roadmap.js` + `lib/roadmap.css`) and automatically steps aside if the server extension already rendered the board.
  - Multi-URL Phabricator profile manager (`options.html`) with Conduit connection testing (`user.whoami`) and multiple release patterns per URL (auto-selecting the pattern matching each task tree).
  - Toolbar popup (`popup.html`) with a per-task **"Render roadmap"** toggle switch (renders any epic inline even without a `RoadmapPhabricatorRender` line in the task description), release-pattern override selector, and live refresh.
  - Phabricator-styled in-board **Create Task / Subtask** dialog (with live Conduit user list, priority, release, Fibonacci days, description), **Set Fibonacci days** (task & release capacity), Enlarge, and `F11` browser fullscreen.
- **Automated Test Suite & Release Packaging (`tests/`, `scripts/package.py`):**
  - PHP 5.6 syntax lint, full + view-only JS syntax checks, vendor-sync check, PHP unit tests, JS unit tests, live Docker Phabricator integration tests, and headless Playwright E2E tests for standalone HTML, embedded Phabricator, and the MV3 Chrome extension.
  - Release bundler (`scripts/package.py`) and GitHub Actions workflow (`.github/workflows/release.yml`) producing `phabricator-roadmap-ext-vX.Y.Z.zip` and `phabricator-roadmap-chrome-vX.Y.Z.zip`.

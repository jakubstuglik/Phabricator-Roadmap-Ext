# Changelog

All notable changes to `Phabricator-Roadmap-Ext` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

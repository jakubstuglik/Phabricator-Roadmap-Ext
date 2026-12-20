# Changelog

All notable changes to `Phabricator-Roadmap-Ext` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.10.0] - 2026-12-20

### Added
- **Opt-In Layout / Column Resize Mode (`⇔` Toolbar Toggle & Release-Band Menu):**
  - Click the compact **`⇔`** icon next to **Compact** (or right-click any release band → **Resize columns**) to unlock draggable vertical column separators without ever interfering with column scrollbars during normal use.
  - **Single-column drag** resizes that specific column (`220px – 680px`); **`Shift + Drag`** resizes all unfolded columns uniformly; **double-click** a separator to reset that column (`Shift + Double-click` or **`Reset all`** clears all custom widths, `Esc` exits cleanly). Persisted per board in `localStorage` across Phabricator, Chrome Extension, and static exports.

### Changed
- **Improved Default Column Widths:** Balanced default widths to `No release: 340px`, `Current`/`Next: 380px`, and `Future`/`Past: 320px` (up from `280px`), counting nesting depth padding (`+24px/level`) only for currently unfolded visible levels.

## [1.9.0] - 2026-12-20

### Added
- **Inline & Multi-Select Tag Editing (PHP Server Extension + Chrome Extension + Standalone `--edit`):**
  - Hovering any editable card's tag area (or `+ tag` hint on untagged cards) reveals a subtle dashed frame (`Click to edit tags`) and opens a Phabricator-style autocomplete tokenizer popover backed by live project search (`action: "searchProjects"` / `PhabricatorProjectQuery` / Conduit `project.search`), also accessible via right-click → **Edit tags**.
  - Added a tri-state **`Tags ▾`** bulk editor on `#rm-bulk-bar` for Select Mode so multi-selected tasks with differing tag sets can add/remove tags cleanly via per-task deltas with full `Ctrl+Z` undo.
  - Release-pattern tags are automatically excluded from the Tag Editor so release band placement stays safely managed by drag-and-drop and the Release picker.
- **Named Staging / Draft Mode (`Draft` Toolbar Button — General, Source-Agnostic Change Staging):**
  - Toggle **`Draft`** to stage edits locally in browser storage with **zero Phabricator writes and zero subscriber notifications** until explicitly pushed.
  - Supports **multiple named plans per board** (create, rename, switch, delete), instant **Staged ↔ Live** view switching, silent local **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y`), inline card diff badges (`2.112 → 2.113`, `High → Normal`, `+Tag`), and a collapsible side **Staging Review Drawer** organized into logical review batches with per-batch **Focus** spotlighting and release-load impact summary.
  - **Import / Export Plan JSON (`schemaVersion: 1`):** Share named staging plans or import externally generated JSON change batches (e.g. from CLI/AI triage scripts) directly into the visual Staging Review Drawer.
  - **Conflict-Checked Coalesced Atomic Push (`action: "commitBatch"`):** Detects live Phabricator changes since staging (offering per-conflict **Keep Live** vs **Overwrite**), skips fields that already match live, and merges all staged edits for the same task across all batches into a **single `maniphest.edit` / transaction call per task** (1 notification per touched task).
  - **Distinct Post-Push Rollback Banner:** Displays a dedicated amber warning banner (`⚠ Pushed "<Plan Name>" … · Rollback last push`) with explicit confirmation modal (separate from Select Mode's `Ctrl+Z` undo).

### Fixed
- **Chrome GPU Compositor Stability on Large Boards:**
  - Collapsed the `#rm-wires` `<svg>` overlay to `0×0` (`display: none`) when a board has zero cross-column dependency wires and short-circuited scroll-triggered wire redraws when none exist, eliminating unnecessary giant GPU texture allocations and scroll reflows on 500-task Workboards.

## [1.8.0] - 2026-12-19

### Added
- **Opt-In Select Mode & Floating Bulk Action Bar (PHP Server Extension + Chrome Extension + Standalone `--edit`):**
  - Enter via **`Select`** in the top toolbar (shortcut **`S`**) or any release band's right-click menu → **Select tasks in `<release>`**; press **`Esc`** or **Done** to exit.
  - While active, drag-and-drop pauses so clicking cards toggles selection (with **`Shift + Click`** range selection within a column and per-column **`Select all (N)`** scoped strictly to currently visible/filtered cards).
  - Floating bottom action bar (`N selected`) applies bulk **Release**, **Status**, **Priority**, **Assign**, **Workboard Column**, or **Close** (with an in-board confirmation modal listing selected tasks) across selected tasks in a single batch (`action: "bulk"`) with sticky progress indicator and a single board reload.
  - Multi-step **Bulk Undo** (`↶ Undo` button in the floating bar and **`Ctrl + Z`** / **`Cmd + Z`**) stays available while Select Mode remains open to reverse one or more bulk operations back to each task's individual previous state (`action: "bulkUndo"`), clearing automatically when exiting Select Mode.

### Fixed
- **Ultrawide / Fullscreen Top Toolbar Ergonomics:**
  - Capped `.rm-top` horizontal spread at `max-width: 1520px` (and centered the floating bulk bar with `min(50vw, 760px)`) so the top-right action buttons stay comfortably reachable above active release bands on ultrawide displays without crowding the top-left title.

## [1.7.0] - 2026-12-11

### Added
- **Global `Show all` / `Open only` Toolbar Toggle (Shared Board UI):**
  - Added a board-wide **`Show all` / `Open only`** button in the top-right toolbar right before **`First level`** to reveal or hide closed and soft-closed tasks across all release columns in a single click (automatically hidden on Workboards when no closed/soft-closed tasks exist, along with per-column buttons on columns without them).
- **2-Click Priority Picker — Card Top-Left Button & Context Menu (`Set priority`) (PHP Server Extension + Chrome Extension):**
  - Added a compact priority-colored button (`.rm-prio-btn`) at the top-left of every editable card and a **`Set priority`** action in the task right-click context menu.
  - Populated from Phabricator's live priority config (`ManiphestTaskPriority::getConfig()` / `maniphest.priority.search`) and saves via `action: "setPriority"` across both Phabricator PHP server extension, Chrome extension, and standalone `--edit` exports.
- **Sticky Loading Indicator for Workboard Closed-Task Loading:**
  - Bottom-left toast now displays a persistent animated spinner (`Loading closed…`) for the full request duration and `#rm-closed-btn` enters a loading state until data arrives.

### Fixed
- **Workboard `+ Closed` Loading on 500-Task Boards, Visible-Release Scoping & Coherent Open/Closed Filtering (PHP Extension + Chrome Extension):**
  - Gave explicitly requested `+ Closed` tasks their own dedicated 200-task budget independent of the 500-open-task cap (fixing `+ Closed` loading 0 tasks and resetting checkboxes on busy 500-open-task Workboards), added server-side `columnPHIDs` + newest-first ordering for `Done` / `Archived` columns, and scoped column-based closed loading strictly to visible release bands (plus `No release`).
  - Loading closed tasks via `+ Closed` now automatically reveals them (clearing `Open only` for loaded scopes), and clicking an empty Workboard column filter pill such as `Done (0)` or `Archived (0)` automatically loads closed tasks for that column (and clicking a column whose tasks are hidden by `Open only`, such as `To Deploy`, automatically turns off `Open only` so it never shows an empty board).
  - Fixed `TypeError: toast is not a function` when using the 1-click soft-closed status toggle inside the Status popover.
- **Soft-Closed Statuses Hidden Under `Open only`:**
  - Tasks in statuses configured as done-for-planning / soft-closed (e.g. `todeploy`) are now hidden when **`Open only`** is active (matching the column `open` count badge 1-to-1) and revealed with muted grey text (no strikethrough) under **`Show all`**.
- **Faster Single-Task Mutations on Large Workboards (Chrome Extension):**
  - Direct task edits (`setPriority`, `setStatus`, `assign`, `setColumn`, `close`) now send `maniphest.edit` immediately using the card's `taskPhid` instead of pre-crawling the full Workboard before writing, cutting write latency dramatically on 500-task boards.
- **Chrome Web Store API v2 Auto-Publish Workflow:**
  - Migrated `.github/workflows/chrome-web-store.yml` from deprecated v1.1 endpoints to **Chrome Web Store API v2** (`chromewebstore.googleapis.com/upload/v2/...` + `:publish` + async `:fetchStatus` polling) with Google Cloud Service Account authentication.

## [1.6.0] - 2026-12-07

### Added
- **Custom Status Badges & 2-Click Inline Status Picker (PHP Server Extension + Chrome Extension):**
  - Every card now displays its live Maniphest status label (`task.statusName`) as a compact color-coded status pill (supporting arbitrary custom Phabricator statuses such as `Sprint`, `Doing`, `Onhold`, `Todeploy`, `Archived`, etc.).
  - Clicking any editable card's status pill (or right-clicking → **Set status**) opens a 2-click inline Status popover populated from Phabricator's live status list (`ManiphestTaskStatus` / `maniphest.querystatuses`) and saves via `action: "setStatus"`.
- **Soft-Closed / Done-for-Planning Statuses (`roadmap.done-statuses` & Chrome Profile Setting + 1-Click Toggle):**
  - Configure open statuses that represent finished dev work (e.g. `todeploy`, `qa`) in Chrome extension Settings (`options.html`, included in JSON Export/Import & Migrate-to-Phabricator commands), via a **1-click `"Treat <status> as done for planning"` toggle** directly inside the card Status popover (Chrome extension mode), or via Phabricator Config (`roadmap.done-statuses`).
  - Matching tasks render with muted grey text (**no strikethrough**), remain visible under `Open only`, count toward done progress (`0 open`), and are excluded from spillover risks, `⚠ Back dep`, stale alarms, and `↪ Move N to <current>` carryover.
  - Saving Chrome profile settings automatically refreshes open configured Phabricator tabs live and updates existing same-origin profiles instead of creating duplicates.
- **Project Tags on Single-Task Roadmaps with Smart Common-Tag Hiding:**
  - Single-task roadmaps now load and display deduplicated non-release project tag pills on cards (and populate the **All tags** filter dropdown).
  - Tags shared identically across every task on the roadmap are hidden by default to avoid noise, with a **`Show common tags (N)` / `Hide common tags (N)`** toggle button in the filter bar.
- **Chrome Web Store Publishing Kit & Automated Workflow:**
  - Added [PRIVACY.md](PRIVACY.md), copy-paste store listing & permission justifications in [docs/chrome-web-store/STORE_LISTING.md](docs/chrome-web-store/STORE_LISTING.md), demo screenshots & promo tile, and optional tag-triggered publishing workflow [.github/workflows/chrome-web-store.yml](.github/workflows/chrome-web-store.yml).

### Fixed
- **Dependency Direction, Breadcrumb Order & `⚠ Back dep` Risk Semantics (Shared Board UI):**
  - Aligned cross-release arrows, `⚠ Back dep` badges, and live drag guardrails with Phabricator's real blocking model (where a **subtask blocks its parent**): a subtask finishing in an earlier or same release as its parent (`2.110 → 2.111`) now draws as a normal forward left-to-right arrow (`Subtask → Parent`), while an **open subtask scheduled later than its open parent** (`2.112` blocking `2.111`) is flagged as a crimson backward dependency.
  - Closed and soft-closed subtasks/parents no longer trigger false `⚠ Back dep` risk alarms.
  - Ordered cross-release card breadcrumbs as **`Prerequisite (Subtask) → [This task] → Dependent (Parent)`** so prerequisites appear on the left and dependent parents appear on the right, matching the blocking arrow direction.
- **Release Windowing (`max 2 past` / `max 10 future`) & Viewport-Clamped `Set release` Picker:**
  - Windowed board columns and release pickers (`Set release`, Create modals, Workboard `Current` selector, and `+ Closed`) around the current release to at most **2 past** and **10 future** releases — while always retaining any older release column that still has **open** tasks on the board.
  - Re-clamped the `Set release` context menu inside the viewport after populating items (preventing bottom-of-screen overflow on instances with dozens of release projects), auto-scrolled to the current release, and added a **`Show all releases (N)…`** expander with live search input for legacy releases.
- **Fast Prefix-Filtered Release Search & Custom Status Support (Chrome Extension):**
  - `conduit_graph.js` now filters `project.search` by the release pattern's literal prefix (e.g. `2.` for `2.#`, `Sprint-` for `Sprint-*`) so large Phabricator instances with 1,000+ projects fetch all matching releases in a single Conduit call instead of paginating unrelated projects.
  - Workboard mode now queries `maniphest.querystatuses` so custom closed statuses (such as `archived`) and custom open statuses (`sprint`, `todeploy`, etc.) are classified accurately instead of assuming stock Phabricator statuses.
- **Built-in Maniphest Points Hydration on Single-Task Roadmaps (Chrome Extension + CLI):**
  - Hydrated `points` via batched `maniphest.search` after `maniphest.query` tree crawls (since Phabricator's frozen `maniphest.query` endpoint omits the built-in `points` field), fixing points estimates disappearing immediately after saving on single-task roadmaps.
  - Fixed header open-effort summary unit (`pts` vs `d`), wrapped card header badge rows on narrow columns, and normalized whitespace/hyphens/underscores in soft-closed status matching (so e.g. `To Deploy`, `to_deploy`, and `todeploy` all match `todeploy`).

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

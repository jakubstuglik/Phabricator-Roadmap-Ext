# ADR 0004: Workboard Roadmap & PM Planning Mode

- **Status:** Accepted
- **Date:** 2026-12-04

## Context

Single-task roadmaps (`RoadmapPhabricatorRender`) work well for an individual epic that has a single master parent task and a tree of subtasks beneath it. However, project managers also manage entire **Phabricator project workboards** (workflows and backlogs containing 200–600+ open tasks and potentially thousands of historical closed tasks across multiple columns and assignees) where:

- There is **no single master parent task** — many tasks are standalone top-level items while others form small epic/roadmap trees.
- Workboards contain both release tags (often formatted with spaces or parentheses, such as `REL (2.120)`) and non-release category tags (`Bug`, `Maintenance`, `Feature`, team/client tags).
- Daily planning requires fast triage of unassigned / `Needs Triage` / `No release` tasks, filtering by workboard column, quick inline assignment, moving tasks between columns, attaching tasks to parent roadmaps without cross-board dragging, creating new roadmap epics directly on the board, and tracking per-owner workload across releases.
- Loading every archived/closed task on a long-running workboard (5,000+ closed tasks) would degrade server and browser performance.

## Decision

1. **Dual-Runtime Workboard Mode (`boardType: "workboard"`):**
   - **Phabricator PHP 5.6 server extension:**
     - Dedicated bookmarkable URL `/roadmap/board/<project_id>/` (and `/roadmap/board/embed/<project_id>/`, `/roadmap/board/api/<project_id>/`) backed by `extension/RoadmapWorkboardGraph.php`, `RoadmapWorkboardViewController.php`, and `RoadmapWorkboardAPIController.php`.
     - Zero-core-edit entry point via `RoadmapWorkboardMenuBarExtension` (extending `PhabricatorMainMenuBarExtension`), displaying a **`Roadmap View`** link in Phabricator's top menu bar on `/project/board/<id>/` and `/project/view/<id>/`.
   - **Chrome / Chromium MV3 extension:**
     - Injects a **`Roadmap View`** / **`← Workboard`** toggle button directly into the workboard action bar on `/project/board/<id>/` and supports per-board toggling and release-pattern overrides in `popup.html` / `popup.js`.
     - Loads and mutates the workboard directly via Conduit (`project.column.search`, `maniphest.search` with `columns` + `projects` attachments, `edge.search`, `phid.query`, `maniphest.edit`) in `chrome-extension/conduit_graph.js` with full parity.
   - **Shared Board UI:** Both runtimes share `lib/roadmap.js` and `lib/roadmap.css` (synced to `chrome-extension/vendor/`). Single-task roadmaps (`boardType !== "workboard"`) remain completely untouched.

2. **Strict Project-Boundary Loading & Scoped Closed-Task Loader:**
   - Workboard mode loads **only tasks belonging to the target project** (capped at `MAX_WORKBOARD_TASKS = 500`), never crawling unbounded external subtrees. Any parent or subtask outside the workboard is resolved via lightweight handles and displayed as a clickable external reference (`↗ Tnnn`).
   - **Open tasks load by default.** Closed tasks are counted (`closedAvailableCount`) without fetching all of them; a **`+ Closed (N)`** popover lets the user load closed tasks scoped to specific release(s) and/or column(s).

3. **Auto-Detected Release Patterns & Remembered Current Release:**
   - If no explicit pattern is provided and the configured pattern matches nothing on the board, `RoadmapWorkboardGraph::resolveReleasePattern()` and `autoDetectReleasePattern()` inspect the board's project tags for versioned groups (e.g. `REL (2.#)` from `REL (2.100)`, `REL (2.110)`, `REL (2.120)`). Users can switch patterns live from the header.
   - Because workboards have no root task holding a "current" release tag, the header provides a **Current Release** selector (defaulting to the lowest release containing open work and persisted per project in `localStorage`).

4. **Scale-Aware Workboard Ergonomics & Shared PM Actions:**
   - Columns scroll independently (`overflow-y: auto` per release band) with `requestAnimationFrame`-throttled dependency wire redraws so scrolling deep into `No release` never scrolls target release bands off-screen.
   - `No release` offers quick triage sorting (`Priority`, `Workboard column`, `Unassigned first`, `Newest`), and unfiltered workboard columns progressively cap initial rendering at 50 top-level branches (`Show 50 more` / `All`).
   - Dynamic **Workboard Column filter pills** sit above the filter bar alongside a **Tag** dropdown and **Needs Triage**, **Unassigned**, and **Roadmaps** chips. In workboard mode, active filters hide non-matching branches (preserving ancestor context for matching descendants) to eliminate scroll clutter on 200+ task boards.
   - **Shared PM Actions (available in both Workboard and Single-Task Roadmap modes):**
     - **2-click inline `Assign to…`** (clicking any card's owner badge or choosing `Assign to…` in the task context menu).
     - **2-click inline `Set column`** (clicking any workboard card's column badge or choosing `Set column` in the context menu).
     - **Searchable `Set parent…` picker** (attaches a task to any roadmap/task on the board or detaches to top level with `parentId = 0`, always preserving external parents outside the board).
     - **`Mark as Roadmap`** (appends `RoadmapPhabricatorRender` with the active release pattern to the task description) and **`+ New Roadmap`** modal to create new roadmap epics directly on the workboard. Additionally, tasks are automatically marked `hasRoadmap = true` when pinned ON in Chrome extension storage (`taskRender`) or when carrying any configured **Roadmap Tag** (`roadmapTags` per Chrome profile / `roadmap.roadmap-tags` site-wide PHP config, case-insensitive exact or `*`/`#`/`?` wildcard match).

## Consequences

- Project managers can triage incoming requests, assign owners, organize work into releases and roadmap subtrees, and balance team workload directly across 200–600 task workboards in both Phabricator server and Chrome extension deployments.
- Single-task roadmaps gain `Assign to…`, `Set parent…`, and `Mark as Roadmap` for free with zero regressions to existing single-task behavior or view-only HTML exports.

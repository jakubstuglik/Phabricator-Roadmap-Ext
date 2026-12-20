# Phabricator Roadmap

A release roadmap board for stock Phabricator (2021 stable, PHP 5.6) — available **both** as a **[Chrome Web Store extension](#chrome--chromium-extension-no-server-install-required)** (zero server-side installation, talks directly to Phabricator via Conduit API) and as a **drop-in [Phabricator server extension](#install-on-an-existing-phabricator)** (zero database migrations and zero edits to core Phabricator files), plus a standalone HTML snapshot exporter. Maniphest tasks, subtask edges, project tags, and custom fields always remain the single source of truth.

> **Choose how to install:**
> - **Individual / zero-server setup (Recommended to start):** Install **[Phabricator Roadmap on the Chrome Web Store](https://chromewebstore.google.com/detail/phabricator-roadmap/pklbbhkfamiapjbppjeccljhhaioonbb)** (automatic updates, works on any stock Phabricator via Conduit API — or [load unpacked in Developer Mode](#option-b-manual--developer-mode-install-unpacked)).
> - **Team-wide server setup:** Drop `extension/` + `lib/` into your Phabricator server's `src/extensions/` ([server install steps](#install-on-an-existing-phabricator)) — includes a 1-click migration tool in Chrome extension Settings to transfer local pins, capacities, and config when you upgrade.

![Roadmap board rendered directly inside a Phabricator task description (T35 Quality program), replacing the stock task graph.](docs/screenshots/embedded-task.png)

## Key Features

- **Zero-schema Maniphest embed:** Add the single line `RoadmapPhabricatorRender` to any task description to render its interactive release board in place, hide the stock Related Objects task graph, and fold noisy non-comment history updates while leaving comments untouched.
- **Workboard Roadmap & PM Planning Mode:** Open any Phabricator project workboard (workflow or backlog with 200–600+ tasks) as an interactive release roadmap via the **`Roadmap View`** button on `/project/board/<id>/` (navigating to `/roadmap/board/<id>/` in the server extension, or toggling an inline full-viewport overlay in the Chrome extension). Includes dynamic workboard column filter pills, tag & `Needs Triage` / `Unassigned` / `Roadmaps` filters, independently scrollable release bands, `No release` triage sorting, a scoped **`+ Closed (N)`** loader, a remembered **Current Release** selector, auto-detected release patterns (including spaces/parentheses like `REL (2.#)`), and **`+ New Roadmap`** creation.
- **Opt-in Bulk Select Mode (`Select` / `S`):** Toggle **Select** in the toolbar (or right-click a release band → **Select tasks in `<release>`**) to pick multiple visible cards (click, **`Shift + Click`** range select, or per-column **Select all**) and apply bulk **Release**, **Status**, **Priority**, **Assign**, **Workboard Column**, or **Close** (with confirmation modal) from a floating bottom action bar in one batch + one reload, with multi-step **`↶ Undo` / `Ctrl + Z`** while Select Mode stays open. Press **`Esc`** to exit cleanly and resume normal drag-and-drop.
- **2-click inline Assignment, Status, Priority, Column Move, `Set parent…` & `Mark as Roadmap`:** Click any card's owner badge (or right-click → **Assign to…**) to reassign tasks; click any card's status pill (or right-click → **Set status**) to change status; click the compact priority dot at the top-left of any card (or right-click → **Set priority**) to change priority; click a workboard card's column badge to move workboard columns; use **Set parent…** for searchable reparenting/detaching across large boards; and use **Mark as Roadmap** to promote any task into a roadmap epic.
- **Executive health & risk strip:** A live progress bar in the header summarizes overall completion (`done / total (%) · Xd open`) alongside a clickable **`⚠ N risks`** pill (highlighting backward dependencies, overdue deadlines, and open spillover sitting in past releases).
- **Instant search & quick filter bar:** Press `/` (or click the search box) to filter by title, `T`-number, owner, status, or release, or toggle one-click chips (**Unestimated**, **Hot / Blocked**, **Stale**, **Risks**) and an **All owners** dropdown. Non-matching cards dim cleanly while folded past-release bands and collapsed parent nests automatically unfold to reveal every matching card — and fold back when you clear the filter.
- **1-click "Carry Over Spillover" on past releases:** When a past release band still has open tasks, click the **`↪ Move N to <current>`** pill in the band header (or right-click the band → **Move N open tasks to `<current>`**) to move all open spillover tasks to the current release in one shot across Phabricator embedded, Chrome extension, and standalone `--edit` modes.
- **Owner Workload Breakdown Drawer (`Workload` / `W`):** Toggle an in-board matrix showing open tasks and open Fibonacci days per owner (including `(unassigned)`) across every active release, with proportional capacity load bars, overload cues, and 1-click owner filtering directly from any row — works in both editable and view-only snapshots.
- **Aging / Stale Task Indicator (`⏳ Nd`):** Automatically flags open tasks with no updates in 14+ days (stronger accent at 30+ days) using Phabricator's `dateModified`, adds a dedicated **Stale** filter chip, and displays the exact last-updated date and age in the `+` task details panel (`LOCKED` tasks never leak timestamps).
- **Release bands, capacity & overload alerts:** Releases are ordinary Phabricator project tags (defaults to `Sprint-*`, configurable site-wide via `roadmap.release-pattern` or per board with simple wildcards like `releases:2.#` or `releases:2.100,2.120,2.140`). Release columns and pickers are automatically windowed around the current release (at most **2 past** and **10 future** releases, while always keeping older releases that still have open work, plus a filterable **Show all releases** option in `Set release`). Each band tracks open count, assigned days vs. capacity, crimson **`+Xd over`** overload badges, clickable **`N unest.`** pills, and a discoverable **`+ Add task`** footer button.
- **Backward cross-release dependency alarms & drag guardrail:** Whenever a subtask is scheduled in a *later* release than its parent (or a parent depends on a later release), the board draws a crimson dashed dependency arc (even across non-adjacent open columns), tags the card **`⚠ Back dep`**, and warns you live while dragging if a drop would introduce a backward dependency.
- **Custom status pills, 2-click Status picker & soft-closed ("Done-for-Planning") statuses:** Every card shows its live Maniphest status (`Sprint`, `Doing`, `Todeploy`, `Onhold`, `Done`, etc.) as a color-coded pill — click it (or right-click → **Set status**) to change status in two clicks. Configure open dev-complete statuses like `todeploy` (`roadmap.done-statuses` on Phabricator, **Done-for-Planning Statuses** in Chrome extension Settings, or via the 1-click toggle inside the Status popover) so they render muted grey without strikethrough, hide cleanly under **`Open only`** (revealed via per-column or global **`Show all`**), count toward done progress, and never trigger spillover alarms or `Move to <current>` carryover.
- **Project tags on task & workboard views:** Cards show non-release project tags (and populate the **All tags** filter dropdown). On single-task roadmaps, tags shared identically across all tasks are hidden by default to reduce clutter, with a **`Show common tags (N)`** toggle button in the filter bar.
- **2-click inline Fibonacci estimation & subtree rollups:** Click any card's effort badge (`3d` or `+d`) to pick a Fibonacci estimate (`— 1 2 3 5 8 13 21`) in two clicks without opening a dialog. Parent cards with subtasks display a subtle subtree progress bar (`done/total · Xd` open effort).
- **Hover blast-radius spotlight, Compact density & keyboard shortcuts:** Hover any card to spotlight its connected dependency neighborhood (ancestors, descendants, and wires), press **`W`** for **Workload**, press **`C`** (or click **Compact**) for a high-density executive view, and press **`?`** to view keyboard shortcuts (`/` search, `W` workload, `C` compact, `Esc` clear/close, `Right-click / Ctrl / Esc` cancel drag).
- **Clean first-load defaults & global `Show all` / `Open only`:** Fresh loads start in **First level** (same-release subtasks folded), past releases folded into 40px vertical rails, and **Open only** enabled across every release band — with a board-wide **`Show all` / `Open only`** button right before **First level** to toggle closed and soft-closed tasks across all bands in one click.
- **Nesting, chains & dependency arrows:** Same-release subtasks nest under their parent with a jump-to-parent `↑` button; cross-release ancestors and children show as clickable breadcrumb chains and smooth curved arrows drawn between adjacent open bands (plus always-visible crimson arcs for backward dependencies).
- **Drag-and-drop planning (`Shift` for open subtree):** Drag cards onto another task tile to reparent as a subtask (shown with an indented placeholder, `Subtask of Tnnn` indicator, a highlight ring on the target parent, and a curved arrow from the placeholder into the parent tile — routing cleanly through the left gutter past any existing siblings), or between tiles / into an open release band to place at the top level under the roadmap root (marked with a concentric `◉ Top level · <release>` indicator). By default, dragging moves only the dragged task (leaving subtask links intact); hold **`Shift`** (before dragging or toggled live mid-drag) to move the task together with all of its **open descendants currently in the same release** (shown with a 3-layer stacked placeholder and `+N open subtasks` pill, while leaving closed tasks and subtasks in other releases untouched). A cursor-following hint reminds you that **Right-click, Ctrl, or Esc** cancels the drag (and turns crimson with a warning — along with the placeholder, arrow, and parent ring — if the drop would create a backward dependency). External parent edges outside the current roadmap are preserved.
- **Context-scoped menus & native Phabricator dialogs:**
  - **Task tile menu:** Set release (inline, no reload), Edit task (own window, reloads with folds intact), Set Fibonacci days (for that task), Add subtask (Phabricator's full native Create Task dialog with parent & release pre-filled), Close, Close as duplicate, Open.
  - **Release band menu:** Set Fibonacci days (for that release's capacity) and Add task (Phabricator's full native Create Task dialog with the roadmap root as parent & that release pre-filled).
- **Permission-safe `LOCKED` tiles:** Tasks the viewer cannot see render as `T<id> LOCKED` without leaking titles, priorities, tags, or subtasks.
- **Chrome / Chromium extension (zero server install):** Embed the exact same live interactive board directly inside any stock Phabricator task page via Conduit — supports multiple Phabricator URLs, multiple release patterns per URL, a per-task **Render roadmap** toggle, and Phabricator-styled in-board Create Task dialogs ([install steps](#chrome--chromium-extension-no-server-install-required)).
- **Standalone HTML snapshots (view-only or `--edit`):** Export any roadmap to a single self-contained HTML file via Conduit — completely offline/token-free by default, or editable via Conduit with `--edit`.

---

## Trigger Syntax & Release Patterns

Put a line starting with `RoadmapPhabricatorRender` in a task's description (lines inside fenced code blocks ```` ``` ```` or `~~~` are ignored):

```
RoadmapPhabricatorRender
RoadmapPhabricatorRender T123
RoadmapPhabricatorRender releases:2.#
RoadmapPhabricatorRender releases:2.100,2.120,2.140
RoadmapPhabricatorRender T123 releases:Sprint-* days:roadmap.fibonacci
```

The task ID, `releases:...` pattern, and `days:` field key may appear in any order:

- **Task ID (`T123`):** Optional. Without it, the board renders the task being viewed.
- **Release pattern (`releases:<pattern>`):** Chooses which project tags count as releases using simple wildcards instead of regexes:
  - `*` matches one or more characters (`Sprint-*` → `Sprint-1`, `Sprint-12`, `Sprint-2026-Q1`)
  - `#` matches digits (`2.#` → `2.100`, `2.120`; ignores `2.notes`)
  - `?` matches a single character (`Q?-2026` → `Q1-2026`)
  - Comma-separated lists match explicit subsets (`releases:2.100,2.120,2.140` or `releases:Sprint-*,Release-*`)
  - Quote patterns containing spaces (`releases:"Sprint #"`). Slash-delimited PCRE regexes (`/^2\.\d+$/`) remain supported as a power-user fallback.
  - **Precedence:** explicit `releases:...` on the task → site-wide Phabricator config `roadmap.release-pattern` → built-in default **`Sprint-*`**. Set `roadmap.release-pattern` once in Phabricator config so tasks only need bare `RoadmapPhabricatorRender`. Other project tags are left untouched.
- **Effort field (`days:<key>`):** Names the Maniphest custom field storing effort days (for example `days:roadmap.fibonacci`; keys stored as `std:maniphest:roadmap.fibonacci` match automatically). Precedence: explicit `days:...` on the task → site-wide config `roadmap.days-field` → auto-detected field whose key or name contains `fibonacci`.

On the local demo, `roadmap.release-pattern` is configured to `2.#` (`T35` shows all `2.xxx` tags), while nested roadmaps select subsets such as `2.100,2.120,2.140`.

---

## Default View, Health Strip & Quick Filters

On a fresh load, the board opens in **First level** (same-release subtasks folded) with **Open only** enabled on every release band (`Show all` reveals closed tasks). Past releases start folded as 40px rails. **Unfold all** opens all non-past columns and nested subtasks while leaving past releases folded. Open any past release with its column arrow.

Every release displays an open-task badge — red when at least one task is open, and a grey circle with a white `0` when all tasks are closed — plus overload (`+Xd over`) and clickable `N unest.` pills when applicable. A thin grey dashed line separates bands.

![Fresh default load: executive progress & risk strip, quick filter bar, First level, Open only on every band, past releases folded into 40px rails, current release 2.120 in green.](docs/screenshots/folded.png)

Use the quick filter bar (`/` to focus search, owner dropdown, **Unestimated**, **Hot / Blocked**, **Risks**) or click **`⚠ N risks`** in the header to zero in on trouble spots. Any folded past-release band or collapsed parent nest containing a matching card automatically unfolds while the filter is active, dimming non-matching tiles, and folds back automatically when you click **Clear** (or press `Esc`).

![Risks filter active: folded past release 2.110 automatically unfolds to reveal spillover risk tasks (with aging badge and 1-click Move to 2.120 carryover pill) while dimming unrelated tiles.](docs/screenshots/filters-and-risks.png)

Click **Workload** (or press `W`) to inspect open Fibonacci days per owner (including `(unassigned)`) across every active release and click any owner row to filter the board directly.

![Owner Workload Breakdown drawer showing open days per owner per release with capacity bars and 1-click owner filtering.](docs/screenshots/workload-drawer.png)

Folding the current release uses the same 40px rail. Curved dependency arrows are drawn between neighbouring open releases — a folded rail does not count as a band in between, so the arrow crosses it and disappears once that band is opened. Backward cross-release dependencies are always rendered in dashed crimson so scheduling mistakes never hide across bands.

![Current release 2.120 folded to a rail with a curved arrow crossing it to 2.130.](docs/screenshots/folded-current.png)

---

## Open Board, Nesting & Cross-Release Chains

A card is indented only when its parent is in the same release. That card shows an `↑` button beside the title that scrolls to its parent and flashes the tile without opening the parent's own subtasks.

When a parent or direct subtask lives in another release, the card shows a breadcrumb chain: external ancestors on the left, the tile's own framed ID, and direct other-release subtasks as a comma-separated list sorted by release and task number. Clicking any ID scrolls the target tile fully into view (below the sticky column header), unfolds its column and same-release ancestors (and switches that band to **Show all** if the target task is closed), and flashes the whole tile.

The **+** button on the right opens the details panel. Each tile shows its assigned owner's username (or `(none)` when unassigned), a clickable effort badge (`3d` / `+d`) that opens the 2-click inline Fibonacci picker, status indicators (**Blocked**, **`● In Progress`**), and a subtree progress rollup bar when the tile has subtasks. When a tile has same-release subtasks, its fold arrow sits above **+**. Use **Compact** (`C`) to tighten vertical density on large boards, **?** for keyboard shortcuts, **Enlarge** to expand the embedded board in place without losing filters or scroll state, and **F11** to enter true browser fullscreen while keeping Phabricator's native dialogs (**Set Fibonacci days**, **Add task**, **Add subtask**) visible and interactive right on top.

![Unfolded board with 2.110 opened and Show all active, showing nested subtasks, struck-through closed titles, and cross-release arrows.](docs/screenshots/open.png)

---

## Priority & Status

The left rail of each card encodes Phabricator priority by both width and color: **Unbreak Now** (widest pink), **Needs Triage** (violet), **High** (red), **Normal** (orange), **Low** (yellow), and **Wishlist** (blue). Closed task titles are grey and struck through while keeping their priority rail color. Nested roadmap tasks receive a blue highlight and a filled **ROADMAP** badge.

![Priority rails, cross-release chains, and card action buttons.](docs/screenshots/priority.png)

---

## Context Menus & Native Phabricator Dialogs

Menus are strictly scoped to what you right-click:

- **Task tile menu:** **Assign to…** (searchable user picker, also available by clicking any card's owner label), **Set release** (inline picker, moves without page reload), **Set status** (also available by clicking any card's status pill), **Set priority** (also available by clicking the priority dot at the top-left of any card), **Set column** (workboard mode, also available by clicking the card's column badge), **Edit tags** (also available by clicking any card's dashed hover tag zone), **Set parent…** (searchable roadmap/task picker or detach to top level), **Mark as Roadmap**, **Edit task** (opens Maniphest edit in its own window and reloads the board with folds intact when saved/closed), **Set Fibonacci days** / **Set Points** (sets *that task's* effort field, even if it has no release tag), **Add subtask** (opens Create Task with *that task* as Parent Task and its release pre-filled), **Close**, **Close as duplicate**, and **Open Tnnn**.

![Task tile context menu.](docs/screenshots/menu-task.png)

- **Release band menu** (right-click a band header or open column area, or click the **`+ Add task`** footer at the bottom of a band): **Set Fibonacci days** (sets *that release's* capacity budget) and **Add task** (opens Phabricator's full native Create Task dialog with the *roadmap root* as Parent Task and *that release* pre-filled).

![Release band context menu on 2.120.](docs/screenshots/menu-release.png)

Inside Phabricator, **Add task** and **Add subtask** open Phabricator's full native `ManiphestEditEngine` **Create Task** dialog right over the roadmap — with every standard and custom field available — and keep you on the roadmap page after creating the task, scrolling to and flashing the new card.

![Native Phabricator Create Task dialog opened over T35 from Add subtask, with Parent Task and Tags pre-filled.](docs/screenshots/create-dialog.png)

---

## Folded Timeline History

Because moving cards, changing release tags, and linking subtasks generates lots of activity entries on a roadmap task, non-comment timeline operations (`.phui-timeline-minor-event`) on the roadmap task's own page start folded behind compact `▸ Show N history updates` toggle bars in chronological order. Task comments (`.phui-timeline-major-event`) remain fully visible and untouched.

![Non-comment timeline history folded behind a collapsible toggle bar right above the comment box on T35.](docs/screenshots/timeline-folded.png)

---

## Workboard Roadmap & PM Planning Mode

Beyond single-epic task roadmaps, you can open **any Phabricator project workboard** (workflows, sprints, or backlogs with 200–600+ open tasks across multiple columns and owners) as an interactive release roadmap — with **no master parent task required**:

### How to Open It
- **With the Phabricator server extension installed:** Open any workboard (`/project/board/<id>/`) or project page (`/project/view/<id>/`) and click the **`Roadmap View`** pill in Phabricator's top navigation bar — or bookmark `/roadmap/board/<id>/` directly.
- **With the Chrome / Chromium extension (zero server install):** Open any `/project/board/<id>/` page and click the injected **`Roadmap View`** button in the workboard action bar (or flip the switch in the extension toolbar popup) to toggle a full-viewport roadmap overlay right inside the workboard. Click **`← Workboard`** to return to Phabricator's native columns.

![High-contrast Roadmap View button in Phabricator's top navigation bar on a project workboard (/project/board/10/).](docs/screenshots/workboard-entry.png)

### Designed for Real 200–600+ Task Workboards
- **Color-coded workboard columns & 1-click filtering:** Every column on the board (`Incoming`, `Backlog`, `Sprint`, `Doing`, `On Hold`, `To Deploy`, `Done`, or any custom column names) gets a distinct color scheme shown both in the top **Column Filter Strip** and as a clickable badge on each card. Unlike single-task roadmaps (which dim non-matching cards), workboard filters **hide non-matching branches** (keeping ancestor context for matching subtasks) so clicking **`Incoming (24)`** or **`Unassigned (46)`** immediately clears clutter.
- **Independently scrollable release bands:** Each release column scrolls vertically on its own — scrolling deep into **`No release`** while triaging incoming requests never scrolls your target release bands off-screen, and clicking cross-release breadcrumbs or performing inline edits preserves every other column's scroll position.
- **Fast `No release` triage & progressive rendering:** Sort **`No release`** by **Priority**, **Workboard column**, **Unassigned first**, or **Newest**. Large unfiltered columns progressively cap initial rendering at 50 top-level branches (**Show 50 more** / **All**) to stay snappy at 60 fps.
- **Auto-detected release patterns & remembered Current Release:** If the configured pattern does not match tags on the workboard, the board automatically detects versioned project tag groups (including spaces and parentheses like `REL (2.#)` → `REL (2.100)`, `REL (2.110)`, `REL (2.120)`). Switch patterns live from the **`Pattern:`** pill in the header, and pick the active **`Current`** release from the header dropdown (remembered per project in `localStorage`). Non-release project tags (`Bug`, `Maintenance`, team/client tags) appear as subtle tag pills and populate the **All tags** filter dropdown.
- **Scale-safe loading & scoped `+ Closed (N)` loader:** Workboard mode loads open tasks belonging strictly to that project (capped at 500, without crawling unbounded external trees; parents or subtasks outside the project appear as clickable `↗ Tnnn` links). The header health bar still reflects total board progress including closed tasks (`33 / 200 done (17%) · 167 open`), and clicking **`+ Closed (N)`** lets you load archived/closed tasks scoped to specific release(s) and/or column(s) so thousands of historical tasks never freeze the browser.

![Workboard Roadmap view of a 200-task multi-user project (/roadmap/board/10/) with color-coded column filters, Current Release picker, No release triage sort, capacity bars, and independently scrollable release bands.](docs/screenshots/workboard-roadmap.png)

### Rapid PM Planning Actions (Workboard & Single-Task Roadmaps)
- **2-click inline `Assign to…`:** Click any card's owner badge (or right-click → **Assign to…**) to open a searchable user picker and reassign tasks in two clicks — available on both workboards and single-task roadmaps.
- **2-click inline `Set column`:** Click any workboard card's colored column badge (or right-click → **Set column**) to move it between Phabricator workboard columns without leaving the roadmap.
- **Searchable `Set parent…` modal:** Right-click any card → **Set parent…** to attach it under any roadmap epic or task on the board (roadmaps listed first, with instant search and **click to show all**) or detach to **Top level** (`parentId = 0`, always preserving external parents outside the board).
- **`+ New Roadmap` & `Mark as Roadmap`:** Click **`+ New Roadmap`** in the header to create a new roadmap epic directly on the workboard (with release, column, owner, priority, effort, and `RoadmapPhabricatorRender` pre-wired), or right-click any existing task → **Mark as Roadmap** to promote it into a roadmap tree.
- **Drag-and-drop & `Shift + Drag`:** Drag a card onto another card to make it a subtask; drop into open space in a release band to place it at top level (`parentId = 0`); hold **`Shift`** to move its open same-release descendants together. Rapid consecutive inline edits are automatically sequenced so earlier network responses never overwrite newer clicks.
- **Inline & Bulk Tag Editing:** Hover any card's tag area (or `+ tag` hint) for a subtle dashed frame and click to edit non-release Phabricator project tags with live autocomplete (`project.search` / `PhabricatorProjectQuery`). In Select Mode, use **`Tags ▾`** on the floating bulk bar for tri-state add/remove tag edits across heterogeneous selections with full `Ctrl+Z` undo.
- **Named Staging / Draft Mode (`Draft`):** Toggle **`Draft`** in the top toolbar to plan reorganizations locally across one or more **named plans** saved in browser storage — zero Phabricator writes and zero subscriber notifications while editing. Switch instantly between **Staged** and **Live** views, undo/redo silently (`Ctrl+Z` / `Ctrl+Y`), inspect logical batches and release-load deltas in the side **Review** drawer, **Import / Export Plan JSON** (great for sharing plans or reviewing externally generated triage proposals), and click **`Push`** to resolve any live conflicts and commit all edits per task as a **single coalesced `maniphest.edit` notification**. A distinct amber post-push **Rollback** banner stays available afterward.
- **Opt-In Layout / Column Resize Mode (`⇔`):** Click the **`⇔`** button next to **Compact** (or right-click a release band → **Resize columns**) to drag column separators (`220–680px`) without colliding with column scrollbars during normal browsing. Normal drag resizes one column; **`Shift + Drag`** resizes all unfolded columns uniformly; double-click a border or click **`Reset all`** to restore defaults (persisted per board in `localStorage`).

![Daily triage flow: Incoming column filter active with the 2-click searchable Assign popover open on a card.](docs/screenshots/workboard-triage.png)

---

## Standalone HTML Export

Generate a self-contained HTML file from Phabricator via Conduit. By default the file is **view-only**: all `//<edit>` blocks are stripped, no Conduit token is embedded, and the page title and header clearly label it as a **Static** snapshot with its generation timestamp.

1. Copy `params.example.json` to `params.json` in the repository root (`params.json` is gitignored):

```json
{
  "address": "http://phabricator.localtest.me:8088/",
  "token": "api-token-from-phabricator"
}
```

2. Render a view-only snapshot:

```powershell
php bin/roadmap.php --task T35 --out out/roadmap.html
```

3. Add `--edit` to generate an editable standalone HTML file (saves via Conduit `maniphest.edit` / `project.edit` using styled in-board modals for Fibonacci days and Phabricator's native Create/Edit Task pages; **contains your Conduit token — never commit or publish it**):

```powershell
php bin/roadmap.php --task T35 --out out/roadmap-edit.html --edit
```

Optional CLI flags and `params.json` keys:
- `--params path/to/params.json` — read address and token from another file.
- `--releases "2.#"` (or `"releasePattern": "2.#"` in `params.json`) — default release pattern when the root task's trigger line doesn't specify one (otherwise defaults to `Sprint-*`).
- `--days roadmap.fibonacci` (or `"daysField": "roadmap.fibonacci"` in `params.json`) — default effort custom field key.
- `--api http://internal-host/` — talk to an internal Conduit URL (e.g. inside Docker) while keeping `params.json`'s public `address` in all generated links and endpoints.

On the local Docker demo, you can also export a view-only snapshot directly inside the container without a token:

```powershell
docker exec phab-roadmap-phabricator-1 php /opt/phabricator-seed/export.php
```

---

## Chrome / Chromium Extension (No Server Install Required)

If you cannot (or don't yet want to) install the PHP extension on your Phabricator server, use the **Manifest V3 Chrome/Chromium extension**. It embeds the exact same live interactive board directly inside any Phabricator task page or Workboard using the Conduit API — with zero PHP or server-side setup required.

### Option A: Install from the Chrome Web Store (Recommended)

1. Open **[Phabricator Roadmap on the Chrome Web Store](https://chromewebstore.google.com/detail/phabricator-roadmap/pklbbhkfamiapjbppjeccljhhaioonbb)** and click **Add to Chrome** (also works in Brave and other Chromium browsers).
2. *(Optional)* Pin **Phabricator Roadmap** to your browser toolbar from the puzzle-piece Extensions menu.
3. **Automatic updates:** Chrome updates the extension automatically in the background whenever a new release ships (or click **Update** in `chrome://extensions` with Developer mode enabled).

### Option B: Manual / Developer Mode Install (Unpacked)

For offline environments, custom builds, or local development, you can also install it manually in Developer Mode:

1. Download `phabricator-roadmap-chrome-vX.Y.Z.zip` from [GitHub Releases](https://github.com/jakubstuglik/Phabricator-Roadmap-Ext/releases) and extract it to a permanent folder on your machine (or clone this repo and use its `chrome-extension/` folder directly).
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`), enable **Developer mode** (top-right toggle), click **Load unpacked**, and select the folder containing `manifest.json`.
3. To update an unpacked install later, unzip the newer release over the same folder (or `git pull` + `python scripts/package.py --sync`), click **Reload (↻)** on **Phabricator Roadmap** in `chrome://extensions`, and refresh open Phabricator tabs (`F5`).

### Configure & Use

1. **Configure your Phabricator URL(s) & Conduit token:**
   - In Phabricator, open **Settings → Conduit API Tokens** and generate an API token (`api-...`).
   - Click the **Phabricator Roadmap** toolbar icon → **Settings** (or **Details → Extension options** in `chrome://extensions`) and add one or more Phabricator profiles:
     - **Profile Name** and **Base URL** (e.g. `https://phab.company.com`)
     - **Conduit API Token** (stored locally in `chrome.storage.local` only — see [PRIVACY.md](PRIVACY.md); click **Test connection** to verify `Connected as @youruser`)
     - **Release Tag Patterns** (one per line, e.g. `2.#`, `Sprint-*`, `2.100,2.120,2.140` — the extension automatically picks whichever pattern matches each task tree)
     - Optional **Roadmap Tags** (comma-separated project tag names or globs, e.g. `Roadmap, Epic, Milestone-*` — tasks carrying any matching tag automatically get the **`ROADMAP`** badge on boards and auto-render when opened, without adding `RoadmapPhabricatorRender` to task descriptions)
     - **“Mark as Roadmap” Action** — choose whether **Mark as Roadmap** and **+ New Roadmap** **Pin locally in Chrome** (default — zero edits to Phabricator descriptions), **Add first Roadmap Tag** (shared with teammates via Phabricator tags), or **Append `RoadmapPhabricatorRender`**
     - Optional **Effort Field** — leave blank to auto-detect a `fibonacci` custom field and automatically fall back to Phabricator's built-in Maniphest **`Points`** on unmodified instances (or enter `points` explicitly, or a custom field key like `roadmap.fibonacci`)
     - Optional **Done-for-Planning / Soft-Closed Statuses** — comma-separated open status keys or names (e.g. `todeploy, qa`) treated as dev-complete (also toggleable in 1 click directly from any card's Status popover)
   - Click **Save Profile**.
2. **Use on Maniphest tasks (`/T123`), Workboards (`/project/board/<id>/`), and Project Overviews (`/project/view/<id>/`):**
   - **Tasks (`/T123`):** Tasks containing `RoadmapPhabricatorRender` (or carrying any configured **Roadmap Tag**) render automatically (unless the Phabricator server extension already rendered `iframe.roadmap-frame`, in which case the Chrome extension steps aside automatically). On any task **without** a trigger or roadmap tag, click the extension toolbar icon and flip **Render roadmap** ON (or visit `/T123#roadmap`) to embed the live board inline.
   - **Workboards & Project Views (`/project/board/<id>/`, `/project/view/<id>/`):** Click the injected **`Roadmap View`** button (or flip the switch in the extension toolbar popup, or bookmark `/project/board/<id>/#roadmap`) to open the full Workboard Roadmap inline via Conduit — with auto-detected release patterns, column filter pills (clicking empty closed columns like `Done (0)` loads closed tasks automatically), 2-click inline `Assign`, `Set status`, `Set priority`, & `Set column`, `Set parent…`, `Mark as Roadmap` / `Unmark Roadmap`, `Close as duplicate`, `+ New Roadmap`, local browser release capacity budgets when no server capacity custom field exists, and scoped `+ Closed` loading.
   - Every edit writes straight to Phabricator via Conduit and refreshes live.
3. **Backup, share & migrate to the PHP server extension later (`options.html`):**
   - Use **Export Settings (JSON)** / **Import Settings (JSON)** in Settings to share profiles, release patterns, Roadmap Tags, done statuses, pins, and local capacities with teammates (**Conduit API tokens are never exported**).
   - When your team later installs the PHP server extension, use **Migrate Local Chrome Settings to Phabricator Server** in Settings to copy ready-to-run `./bin/config set` commands (including `roadmap.roadmap-tags` and `roadmap.done-statuses`) and batch-transfer your locally pinned roadmaps and local release capacities into Phabricator in one click.

---

## Install on an Existing Phabricator

The extension consists solely of the PHP files in `extension/` and the renderer assets in `lib/`. There are no database migrations and no application to enable — Phabricator automatically loads `.php` files under `phabricator/src/extensions/`.

From your Phabricator install directory (`/srv/phabricator` in the Docker image):

```bash
cp /path/to/Phabricator-Roadmap-Ext/extension/*.php src/extensions/
cp -a /path/to/Phabricator-Roadmap-Ext/lib src/extensions/roadmap-lib
```

Make sure the web server user can read the files, then reload Apache or PHP-FPM:

```bash
sudo service apache2 reload
```

Configure your site-wide default release tag pattern (defaults to `Sprint-*`; also editable in the Phabricator web UI under **Config → Roadmap**):

```bash
./bin/config set roadmap.release-pattern "2.#"
```

*(Optional)* Configure **tag-triggered roadmap rendering** so any task carrying a matching project tag (e.g. `#Roadmap` or `#Epic`) automatically renders its inline Roadmap board on `/T<id>` and gets the `ROADMAP` badge without adding `RoadmapPhabricatorRender` to the description:

```bash
./bin/config set roadmap.roadmap-tags "Roadmap, Epic"
```

Fibonacci days, deadlines, and release capacity are ordinary Maniphest/Project custom fields (the board still works without them). Inspect your existing config first (`bin/config set` replaces the entire value):

```bash
./bin/config get maniphest.custom-field-definitions
./bin/config get projects.custom-field-definitions
```

Example custom field configuration used by the demo:

```bash
./bin/config set maniphest.custom-field-definitions --stdin <<'EOF'
{
  "roadmap.fibonacci": {
    "name": "Fibonacci days",
    "type": "int",
    "caption": "Effort in Fibonacci days."
  },
  "roadmap.deadline": {
    "name": "Deadline",
    "type": "date",
    "caption": "Target date used by the roadmap."
  }
}
EOF

./bin/config set projects.custom-field-definitions --stdin <<'EOF'
{
  "roadmap.capacity": {
    "name": "Fibonacci days",
    "type": "int",
    "caption": "How many Fibonacci days this release can hold."
  }
}
EOF
```

Add `RoadmapPhabricatorRender` on its own line in a task's description and save. The board embeds in place (and is also accessible at `/roadmap/<id>/`). Tasks without that line stay normal Phabricator tasks.

---

## Local Demo & Automated Tests

Start the pinned stock Phabricator (2021-03-12, PHP 5.6.40) + MySQL 5.7 container:

```powershell
docker compose up -d
```

Open [http://phabricator.localtest.me:8088/T35](http://phabricator.localtest.me:8088/T35) for the single-task roadmap demo (seeded by [docker/phabricator/seed.php](docker/phabricator/seed.php)), or [http://phabricator.localtest.me:8088/project/board/10/](http://phabricator.localtest.me:8088/project/board/10/) and [http://phabricator.localtest.me:8088/roadmap/board/10/](http://phabricator.localtest.me:8088/roadmap/board/10/) for the 200-task multi-user workboard demo (seeded by [docker/phabricator/seed_workboard.php](docker/phabricator/seed_workboard.php)).

Run the full automated test suite (PHP 5.6 syntax lint, JS full + view-only syntax check, shared vendor sync check, PHP unit tests, JS unit tests, live local Phabricator integration tests, headless Playwright E2E tests, and headless MV3 Chrome extension E2E tests):

```powershell
python tests/run.py
```

Build both release archives (`dist/phabricator-roadmap-ext-vX.Y.Z.zip` and `dist/phabricator-roadmap-chrome-vX.Y.Z.zip`):

```powershell
python scripts/package.py --version 1.8.0
```

Release history is tracked in [CHANGELOG.md](CHANGELOG.md), planned features and fixes live in [TODO.md](TODO.md), architecture decisions are recorded in [docs/adr/](docs/adr/), and contributor/agent guidelines are in [AGENTS.md](AGENTS.md).

## License

Licensed under the [Apache License, Version 2.0](LICENSE).

# Phabricator Roadmap

A release roadmap board for stock Phabricator (2021 stable, PHP 5.6) — with **zero database migrations** and **zero edits to core Phabricator files**. Maniphest tasks, subtask edges, project tags, and custom fields remain the single source of truth.

![Roadmap board rendered directly inside a Phabricator task description (T35 Quality program), replacing the stock task graph.](docs/screenshots/embedded-task.png)

## Key Features

- **Zero-schema Maniphest embed:** Add the single line `RoadmapPhabricatorRender` to any task description to render its interactive release board in place, hide the stock Related Objects task graph, and fold noisy non-comment history updates while leaving comments untouched.
- **Executive health & risk strip:** A live progress bar in the header summarizes overall completion (`done / total (%) · Xd open`) alongside a clickable **`⚠ N risks`** pill (highlighting backward dependencies, overdue deadlines, and open spillover sitting in past releases).
- **Instant search & quick filter bar:** Press `/` (or click the search box) to filter by title, `T`-number, owner, status, or release, or toggle one-click chips (**Unestimated**, **Hot / Blocked**, **Stale**, **Risks**) and an **All owners** dropdown. Non-matching cards dim cleanly while folded past-release bands and collapsed parent nests automatically unfold to reveal every matching card — and fold back when you clear the filter.
- **1-click "Carry Over Spillover" on past releases:** When a past release band still has open tasks, click the **`↪ Move N to <current>`** pill in the band header (or right-click the band → **Move N open tasks to `<current>`**) to move all open spillover tasks to the current release in one shot across Phabricator embedded, Chrome extension, and standalone `--edit` modes.
- **Owner Workload Breakdown Drawer (`Workload` / `W`):** Toggle an in-board matrix showing open tasks and open Fibonacci days per owner (including `(unassigned)`) across every active release, with proportional capacity load bars, overload cues, and 1-click owner filtering directly from any row — works in both editable and view-only snapshots.
- **Aging / Stale Task Indicator (`⏳ Nd`):** Automatically flags open tasks with no updates in 14+ days (stronger accent at 30+ days) using Phabricator's `dateModified`, adds a dedicated **Stale** filter chip, and displays the exact last-updated date and age in the `+` task details panel (`LOCKED` tasks never leak timestamps).
- **Release bands, capacity & overload alerts:** Releases are ordinary Phabricator project tags (defaults to `Sprint-*`, configurable site-wide via `roadmap.release-pattern` or per board with simple wildcards like `releases:2.#` or `releases:2.100,2.120,2.140`). Each band tracks open count, assigned days vs. capacity, crimson **`+Xd over`** overload badges, clickable **`N unest.`** pills, and a discoverable **`+ Add task`** footer button.
- **Backward cross-release dependency alarms & drag guardrail:** Whenever a subtask is scheduled in a *later* release than its parent (or a parent depends on a later release), the board draws a crimson dashed dependency arc (even across non-adjacent open columns), tags the card **`⚠ Back dep`**, and warns you live while dragging if a drop would introduce a backward dependency.
- **2-click inline Fibonacci estimation & subtree rollups:** Click any card's effort badge (`3d` or `+d`) to pick a Fibonacci estimate (`— 1 2 3 5 8 13 21`) in two clicks without opening a dialog. Parent cards with subtasks display a subtle subtree progress bar (`done/total · Xd` open effort).
- **Hover blast-radius spotlight, Compact density & keyboard shortcuts:** Hover any card to spotlight its connected dependency neighborhood (ancestors, descendants, and wires), press **`W`** for **Workload**, press **`C`** (or click **Compact**) for a high-density executive view, and press **`?`** to view keyboard shortcuts (`/` search, `W` workload, `C` compact, `Esc` clear/close, `Right-click / Ctrl / Esc` cancel drag).
- **Clean first-load defaults:** Fresh loads start in **First level** (same-release subtasks folded), past releases folded into 40px vertical rails, and **Open only** enabled across every release band.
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

- **Task tile menu:** **Set release** (inline picker, moves without page reload), **Edit task** (opens Maniphest edit in its own window and reloads the board with folds intact when saved/closed), **Set Fibonacci days** (sets *that task's* days field, even if it has no release tag), **Add subtask** (opens Phabricator's full native Create Task dialog with *that task* as Parent Task and its release pre-filled), **Close**, **Close as duplicate**, and **Open Tnnn**.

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

If you cannot install the PHP extension on your company Phabricator server, use the included **Manifest V3 Chrome/Chromium extension** in `chrome-extension/`. It embeds the exact same live interactive board directly inside any Phabricator task page using the Conduit API — with zero PHP or local server required:

1. **Get the extension folder:**
   - Download `phabricator-roadmap-chrome-vX.Y.Z.zip` from [GitHub Releases](https://github.com/jakubstuglik/Phabricator-Roadmap-Ext/releases) and extract it to a permanent folder on your machine (or clone this repo and use its `chrome-extension/` folder directly).
2. **Load it in Chrome / Edge / Brave:**
   - Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
   - Enable **Developer mode** (top-right toggle).
   - Click **Load unpacked** and select the extracted folder (the one containing `manifest.json`).
   - *(Optional)* Pin **Phabricator Roadmap** to your browser toolbar from the puzzle-piece Extensions menu.
3. **Configure your Phabricator URL(s) & Conduit token:**
   - In Phabricator, open **Settings → Conduit API Tokens** and generate an API token (`api-...`).
   - Click the **Phabricator Roadmap** toolbar icon → **Settings** (or **Details → Extension options** in `chrome://extensions`) and add one or more Phabricator profiles:
     - **Profile Name** and **Base URL** (e.g. `https://phab.company.com`)
     - **Conduit API Token** (stored locally in Chrome extension storage; click **Test connection** to verify `Connected as @youruser`)
     - **Release Tag Patterns** (one per line, e.g. `2.#`, `Sprint-*`, `2.100,2.120,2.140` — the extension automatically picks whichever pattern matches each task tree)
     - Optional **Custom Days Field** (auto-detected if blank)
   - Click **Save Profile**.
4. **Use on any Maniphest task (`/T123`):**
   - Tasks containing `RoadmapPhabricatorRender` render automatically (unless the Phabricator server extension already rendered `iframe.roadmap-frame`, in which case the Chrome extension steps aside automatically).
   - On any task **without** the trigger line, click the extension toolbar icon and flip **Render roadmap** ON to embed the live board inline and remember that choice across reloads — without adding any trigger text to the task description.
   - Use **Add task** / **Add subtask** (Phabricator-styled in-board dialog with live Conduit assignees, priority, release, Fibonacci days, and description), **Set Fibonacci days**, drag-and-drop, **Enlarge**, and **F11** browser fullscreen — every edit writes to Phabricator via Conduit and refreshes live on `F5`.
5. **Updating later:** Download and unzip the newer release over the same folder (or `git pull` + `python scripts/package.py --sync`), then click the **Reload (↻)** button on **Phabricator Roadmap** in `chrome://extensions` and refresh open Phabricator tabs (`F5`).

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

Open [http://phabricator.localtest.me:8088/T35](http://phabricator.localtest.me:8088/T35) (demo login is seeded by [docker/phabricator/seed.php](docker/phabricator/seed.php)).

Run the full automated test suite (PHP 5.6 syntax lint, JS full + view-only syntax check, shared vendor sync check, PHP unit tests, JS unit tests, live local Phabricator integration tests, headless Playwright E2E tests, and headless MV3 Chrome extension E2E tests):

```powershell
python tests/run.py
```

Build both release archives (`dist/phabricator-roadmap-ext-vX.Y.Z.zip` and `dist/phabricator-roadmap-chrome-vX.Y.Z.zip`):

```powershell
python scripts/package.py --version 1.3.0
```

Release history is tracked in [CHANGELOG.md](CHANGELOG.md), planned features and fixes live in [TODO.md](TODO.md), architecture decisions are recorded in [docs/adr/](docs/adr/), and contributor/agent guidelines are in [AGENTS.md](AGENTS.md).

## License

Licensed under the [Apache License, Version 2.0](LICENSE).

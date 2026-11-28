# Phabricator Roadmap

A release board for stock Phabricator (2021 stable). Releases are project tags named `2.xxx`. A task whose description contains the exact line `RoadmapPhabricatorRender` embeds the board. Add a slash-delimited pattern on that line to choose which project tags are releases. Without one, the board uses `2.xxx` tags (`/^2\.\d+$/`).

```
RoadmapPhabricatorRender
RoadmapPhabricatorRender T123
RoadmapPhabricatorRender /^Sprint-\d+$/
RoadmapPhabricatorRender T123 /^Sprint-\d+$/ days:roadmap.fibonacci
```

The task id, the release pattern, and `days:` may appear in any order. The pattern is read from the task being viewed and applied when the board is built, including Set release, Add task, and the release budget. A nested roadmap can use a different pattern when you open that task. A pattern PHP rejects is ignored, and that board keeps `/^2\.\d+$/`. Other project tags are left in place.

`days:` names the Maniphest custom field that stores Fibonacci days. Without it, the board uses the field whose key or name contains `fibonacci` (the demo field is `roadmap.fibonacci`, label "Fibonacci days"). The value is the field key from `maniphest.custom-field-definitions`, for example `days:roadmap.fibonacci`. A key Phabricator stores as `std:maniphest:roadmap.fibonacci` still matches. An empty or rejected `days:` value keeps the default field. The same renderer writes a standalone HTML file with the board JavaScript inlined.

On the local demo, T34 uses `/^2\.\d+$/`, so the main board is unchanged. Q Security uses `/^2\.1[024]0$/`. Open T35 and 2.110 and 2.130 are not releases there. Q Speed uses `/^2\.1[157]0$/`, Q Import uses `/^2\.1[34]0$/`, and Q Billing uses `/^2\.1[2-7]0$/`.

The shots below are the local demo, T34 Quality program. The current release is the tag on that task, 2.120, and that column is green. Future releases are blue. Past releases are slate and start folded.

## Folded releases

Past releases start as a 40px rail. Unfold all opens the other columns and the nested tasks. It leaves past releases folded. Open a past release with the arrow on that column. Every release shows how many tasks are still open. The count is red when it is at least one, and a grey circle with a white 0 when nothing is open. A thin grey dashed line separates the bands.

![Past releases folded. 2.100 shows a grey 0. The current column is green.](docs/screenshots/folded.png)

Folding the current release uses that same rail. A curved arrow is drawn only between neighbouring releases. A folded band does not count as a neighbour in between, so the arrow crosses it and disappears once that band is opened.

![Current release folded to a rail. An arrow crosses it to the next open release.](docs/screenshots/folded-current.png)

## Open board

A card is indented only when its parent is in the same release. That card has an up arrow beside the name, with a gap so it is not on the title. The arrow scrolls to the parent and flashes the tile. It does not open that parent's own subtasks.

A parent in another release stays on the left of the chain. The id of this tile is framed. Direct subtasks in other releases follow as a comma-separated list, sorted by release and then by task number. Clicking another id scrolls until the whole tile is in view, across and down, below the column header, and flashes the whole tile. The dependency arrow's tip meets the child tile. The curve stops one arrowhead length before that tip.

The **+** on the right of a tile opens the details. The fold button, when the tile has subtasks in this release, sits above the **+**. The left edge is the priority: wider means more severe. A task the viewer cannot see is still a tile: its number, and the title LOCKED.

![Unfold all left 2.100 folded. 2.110 was opened with its own arrow.](docs/screenshots/open.png)

## Menus

Right-click a tile for Set release, Edit task, Add task, Close, Close as duplicate, and Open. Edit task opens the Maniphest edit page in its own window. The roadmap page stays where it is. When the edit is saved, or that window is closed, the board reloads and the folds stay. If the edit moved the task into a folded release, that release opens, and the tile is scrolled into view and flashed.

![Task tile menu, including Edit task](docs/screenshots/menu-task.png)

Right-click a release band, away from a tile, for Set Fibonacci days and Add task.

![Release band menu](docs/screenshots/menu-release.png)

## Priority

Unbreak Now is the widest pink rail, then Needs Triage (violet), High (red), Normal (orange), Low (yellow), Wishlist (blue). Closed titles are grey and struck through. The rail color does not change when a task is closed.

![Priority rails, the chain, and the buttons on the current release](docs/screenshots/priority.png)

## Static HTML

Generating the file is the only step that talks to Phabricator. By default the file is view-only: it does not drag, edit, or call the API, and the edit script is not in the file.

1. Copy `params.example.json` to `params.json` in the repository root. `params.json` is not committed.

```json
{
  "address": "http://phabricator.localtest.me:8088/",
  "token": "api-token-from-phabricator"
}
```

2. Set `address` to the Phabricator site URL. A trailing slash is optional.
3. Set `token` to a Conduit API token. In Phabricator open Settings, then Conduit API Tokens, and generate a token. Paste the token value. Do not commit it.
4. From the repository root, render one roadmap task. The task is the one whose description contains the line `RoadmapPhabricatorRender`.

```
php bin/roadmap.php --task T34 --out out/roadmap.html
```

Add `--edit` when that file should change tasks. Saves go to the Conduit method `maniphest.edit` at `address`, using `token`. The Phabricator page does not do this: its board calls Phabricator directly. The editable file contains the token, so do not publish it or commit it.

```
php bin/roadmap.php --task T34 --out out/roadmap-edit.html --edit
```

The command reads `address` and `token` from `params.json`. Use `--params path/to/params.json` when the file lives somewhere else. The HTML file includes the board JavaScript. Open `out/roadmap.html` in a browser. A view-only file has no Conduit token in it.

On the local Docker demo, this writes the same kind of file without a token, using the tasks already in that Phabricator:

```
docker exec phab-roadmap-phabricator-1 php /opt/phabricator-seed/export.php
```

## Install on a Phabricator that is already running

The embed is the PHP files in `extension/` plus the renderer in `lib/`. There is no database migration and no new application to enable. Phabricator loads every `.php` file under `phabricator/src/extensions/` on each request, including subdirectories. Those files have to parse. A task page that does not contain `RoadmapPhabricatorRender` stays a normal task page.

From the Phabricator install directory (`/srv/phabricator` in the local image):

```
cp /path/to/Phabricator-Roadmap-Ext/extension/*.php src/extensions/
cp -a /path/to/Phabricator-Roadmap-Ext/lib src/extensions/roadmap-lib
```

The web server user has to be able to read the copied files. Reload PHP so it picks them up. This image uses Apache:

```
sudo service apache2 reload
```

If PHP runs under php-fpm, reload that service instead.

Fibonacci days and deadlines are ordinary Maniphest custom fields. The board renders without them. To add the fields this demo uses, merge them into the existing config. `bin/config set` replaces the whole value, so read it first and keep every field that is already there.

```
./bin/config get maniphest.custom-field-definitions
./bin/config get projects.custom-field-definitions
```

On an install that has no custom fields yet, this is the demo set:

```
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

Release tags are projects. The default names are `2.` plus digits. Create those projects in Phabricator, or put a different pattern on the trigger line.

Open a task, edit the description, and add a line of its own:

```
RoadmapPhabricatorRender
```

Save. The description shows the board in place of that line, and the stock Related Objects task graph is hidden. Opening `/roadmap/<id>/` shows the same board. A task with no such line does not load the board.

The standalone HTML file is separate. It is built with `bin/roadmap.php` and does not have to be installed into Phabricator.

## Local demo

```
docker compose up -d
```

Open [http://phabricator.localtest.me:8088/T34](http://phabricator.localtest.me:8088/T34). The admin user is created by `docker/phabricator/seed.php`.

Decisions are in `docs/adr/`.

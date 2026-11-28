# Phabricator Roadmap

A release board for stock Phabricator (2021 stable). Releases are project tags named `2.xxx`. A task whose description contains the exact line `RoadmapPhabricatorRender` embeds the board. Add a slash-delimited pattern on that line to choose which project tags are releases. Without one, the board uses `2.xxx` tags (`/^2\.\d+$/`).

```
RoadmapPhabricatorRender
RoadmapPhabricatorRender T123
RoadmapPhabricatorRender /^Sprint-\d+$/
RoadmapPhabricatorRender T123 /^Sprint-\d+$/
```

The pattern is read from the task being viewed and applied when the board is built, including Set release, Add task, and the release budget. The board header shows that pattern. A nested roadmap can use a different pattern when you open that task. A pattern PHP rejects is ignored, and that board keeps `/^2\.\d+$/`. Other project tags are left in place. The same renderer writes a standalone HTML file with the board JavaScript inlined.

On the local demo, T34 uses `/^2\.\d+$/`, so the main board is unchanged. Q Security uses `/^2\.1[024]0$/`. Open T35 and 2.110 and 2.130 are not releases there. Q Speed uses `/^2\.1[157]0$/`, Q Import uses `/^2\.1[34]0$/`, and Q Billing uses `/^2\.1[2-7]0$/`.

The shots below are the local demo, T34 Quality program. The current release is the tag on that task, 2.120, and that column is green. Future releases are blue. Past releases are slate and start folded.

## Folded releases

Past releases start as a 40px rail. Unfold all opens the other columns and the nested tasks. It leaves past releases folded. Open a past release with the arrow on that column. Every release shows how many tasks are still open. The count is red when it is at least one, and a grey circle with a white 0 when nothing is open. A thin grey dashed line separates the bands.

![Past releases folded. 2.100 shows a grey 0. The current column is green.](docs/screenshots/folded.png)

Folding the current release uses that same rail. A curved arrow is drawn only between neighbouring releases. A folded band does not count as a neighbour in between, so the arrow crosses it and disappears once that band is opened.

![Current release folded to a rail. An arrow crosses it to the next open release.](docs/screenshots/folded-current.png)

## Open board

A card is indented only when its parent is in the same release. That card has an up arrow beside the name, with a gap so it is not on the title. The arrow scrolls to the parent and flashes the tile. It does not open that parent's own subtasks.

A parent in another release stays on the left of the chain. The id of this tile is framed. Direct subtasks in other releases follow as a comma-separated list, sorted by release and then by task number. Clicking another id scrolls to that release and flashes the tile.

The **+** on the right of a tile opens the details. The fold button, when the tile has subtasks in this release, sits above the **+**. The left edge is the priority: wider means more severe. A task the viewer cannot see is still a tile: its number, and the title LOCKED.

![Unfold all left 2.100 folded. 2.110 was opened with its own arrow.](docs/screenshots/open.png)

## Priority

Unbreak Now is the widest pink rail, then Needs Triage (violet), High (red), Normal (orange), Low (yellow), Wishlist (blue). Closed titles are grey and struck through. The rail color does not change when a task is closed.

![Priority rails, the chain, and the buttons on the current release](docs/screenshots/priority.png)

## Static HTML

Generating the file is the only step that talks to Phabricator. Opening the file does not drag, edit, or call the API.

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

The command reads `address` and `token` from `params.json`. Use `--params path/to/params.json` when the file lives somewhere else. The HTML file includes the board JavaScript. Open `out/roadmap.html` in a browser.

On the local Docker demo, this writes the same kind of file without a token, using the tasks already in that Phabricator:

```
docker exec phab-roadmap-phabricator-1 php /opt/phabricator-seed/export.php
```

## Local demo

```
docker compose up -d
```

Open [http://phabricator.localtest.me:8088/T34](http://phabricator.localtest.me:8088/T34). The admin user is created by `docker/phabricator/seed.php`.

Decisions are in `docs/adr/`.

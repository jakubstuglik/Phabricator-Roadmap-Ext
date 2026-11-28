# Phabricator Roadmap

A release board for stock Phabricator (2021 stable). Releases are project tags named `2.xxx`. A task whose description contains the exact line `RoadmapPhabricatorRender` embeds the board. The same renderer writes a standalone HTML file.

The board in these shots is the local demo, T34 Quality program. The current release is the tag on that task, 2.120, and that column is green. Future releases are blue. Past releases are slate and start folded.

## Folded releases

Past releases start as a 40px rail. Unfold all opens the other columns and the nested tasks. It leaves past releases folded. Open a past release with the arrow on that column. The red dot is an open task still sitting in that release, on every column that has one.

![Past releases folded to a narrow rail](docs/screenshots/folded.png)

Folding the current release uses that same rail.

![Current release folded](docs/screenshots/folded-current.png)

## Open board

A card is indented only when its parent is in the same release. A parent in another release stays on the left of the chain. The id of this tile is framed. Direct subtasks in another release follow as a comma-separated list. Clicking another id unfolds that release, scrolls to the tile, and flashes it. The left edge is the priority: wider means more severe.

![Board with releases unfolded](docs/screenshots/open.png)

## Priority

Unbreak Now is the widest pink rail, then Needs Triage (violet), High (red), Normal (orange), Low (yellow), Wishlist (blue). Closed titles are grey and struck through. The rail color does not change when a task is closed.

![Priority rails on the current release](docs/screenshots/priority.png)

## Static HTML

Generating the file is the only step that talks to Phabricator. The file inlines the board JavaScript. Opening it does not drag, edit, or call the API.

1. Copy `params.example.json` to `params.json` in the repository root. `params.json` is not committed.
2. Set `address` to the Phabricator site URL, for example `http://phabricator.localtest.me:8088/`.
3. Set `token` to a Conduit API token. In Phabricator open Settings, then Conduit API Tokens, and generate a token. Paste the token value. Do not commit it.
4. From the repository root, render one roadmap task:

```
php bin/roadmap.php --task T34 --out out/roadmap.html
```

`T34` is the task whose description contains `RoadmapPhabricatorRender`. The command reads `address` and `token` from `params.json`. Use `--params path/to/params.json` when the file lives somewhere else. Open `out/roadmap.html` in a browser.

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

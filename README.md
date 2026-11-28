# Phabricator Roadmap

A release board for stock Phabricator (2021 stable). Releases are project tags named `2.xxx`. A task whose description contains the exact line `RoadmapPhabricatorRender` embeds the board. The same renderer writes a standalone HTML file.

The board in these shots is the local demo, T34 Quality program. The current release is the tag on that task, 2.120, and that column is green. Future releases are blue. Past releases are slate and start folded.

## Folded releases

Past releases start as a 40px rail. Folding any other release does the same. The red dot is an open task still sitting in that release.

![Past releases folded to a narrow rail](docs/screenshots/folded.png)

Folding the current release uses that same rail.

![Current release folded](docs/screenshots/folded-current.png)

## Open board

A card is indented only when its parent is in the same release. A parent in another release stays on the left of the chain. The id of this tile is framed. Direct subtasks in another release follow as a comma-separated list. Clicking another id unfolds that release, scrolls to the tile, and flashes it. The left edge is the priority: wider means more severe.

![Board with releases unfolded](docs/screenshots/open.png)

## Priority

Unbreak Now is the widest pink rail, then Needs Triage (violet), High (red), Normal (orange), Low (yellow), Wishlist (blue). Closed titles are grey and struck through. The rail color does not change when a task is closed.

![Priority rails on the current release](docs/screenshots/priority.png)

## Local demo

```
docker compose up -d
```

Open [http://phabricator.localtest.me:8088/T34](http://phabricator.localtest.me:8088/T34). The standalone file is `out/roadmap.html`. Generating it is the only step that reads Phabricator. The file itself does not drag, edit, or call the API.

Copy `params.example.json` to `params.json` and set `address` and `token`. `php bin/roadmap.php --task T34 --out out/roadmap.html` reads that file.

Decisions are in `docs/adr/`.

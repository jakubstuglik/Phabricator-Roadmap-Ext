# ADR 0001: The roadmap is Maniphest data

## Status

Accepted

## Context

The company install is stock Phabricator from 12 March 2021 (`e7d3bae2`), PHP 5.6, not Phorge. Releases are project tags named `2.xxx`. We need the same picture inside a task and as a standalone HTML file.

## Decision

There is no roadmap table.

- A roadmap is a Maniphest task whose description contains the line `RoadmapPhabricatorRender`. Other remarkup on that task stays normal. An optional task id, an optional slash-delimited pattern, and an optional `days:` field follow on that same line: `RoadmapPhabricatorRender T123 /^Sprint-\d+$/ days:roadmap.fibonacci`.
- The graph is that task plus its subtasks. On this Phabricator a subtask is the "depends on" edge from parent to child.
- A release is a project whose name matches that pattern. With no pattern, or with a pattern PHP rejects, the match is `2.` followed by digits (`/^2\.\d+$/`). The pattern is read from the task being viewed. A nested roadmap uses its own pattern only when that task is opened as the board. A task's release is those tags. Several tags are allowed; the earliest one places the card. Moving a task removes only tags of that pattern.
- The current release is the matching tag on the roadmap task being viewed. Lower tags are past, the next higher tag is the next release, and later tags are future. The trigger line is not printed on the board.
- Task effort is a Maniphest custom field. With no `days:` token, that is the field whose key or name contains `fibonacci` (`roadmap.fibonacci`, label "Fibonacci days"). `days:some.field` reads and writes that field instead. The token is taken from the task being viewed, the same way as the release pattern.
- A release budget is the custom field whose key contains `capacity` on that project (`roadmap.capacity`).
- Deadlines are the custom field whose key contains `deadline` or `due`.
- `out/roadmap.html` is a generated snapshot. The Phabricator task is the source of truth. The generator omits edit code unless `--edit` is passed. With `--edit`, the file contains the Conduit token and saves through `maniphest.edit`. The board inside Phabricator keeps using the application API and does not put a token in the page.

## Consequences

Dragging a card writes a normal Maniphest parent edge and project tags. Anyone who can edit the task can change the board. A nested task that itself contains `RoadmapPhabricatorRender` is included in the parent board and can also be opened as its own roadmap.

There is no schema change. Install by copying the extension classes into `phabricator/src/extensions/` and the `lib` directory to `phabricator/src/extensions/roadmap-lib/`. Phabricator loads every PHP file under `src/extensions/` on each request, so those files must parse. The board reads tasks the viewer can already see.

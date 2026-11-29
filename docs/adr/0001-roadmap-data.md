# ADR 0001: The roadmap is Maniphest data

## Status

Accepted

## Context

The company install is stock Phabricator from 12 March 2021 (`e7d3bae2`), PHP 5.6, not Phorge. Releases are project tags named `2.xxx`. We need the same picture inside a task and as a standalone HTML file.

## Decision

There is no roadmap table.

- A roadmap is a Maniphest task whose description contains the line `RoadmapPhabricatorRender`. Other remarkup on that task stays normal. An optional task id, an optional `releases:<pattern>` (or legacy `/regex/`), and an optional `days:` field follow on that same line: `RoadmapPhabricatorRender T123 releases:2.# days:roadmap.fibonacci`.
- The graph is that task plus its subtasks. On this Phabricator a subtask is the "depends on" edge from parent to child.
- A release is a project whose name matches the active release pattern, resolved in precedence order:
  1. Explicit `releases:...` (or legacy `/regex/`) on the viewed task's `RoadmapPhabricatorRender` line
  2. Site-wide Phabricator config `roadmap.release-pattern` (defined by `RoadmapConfigOptions`, configurable via `./bin/config set roadmap.release-pattern "2.#"` or `/config/group/roadmap/`)
  3. Built-in default `Sprint-*`
- Simple glob syntax is preferred over raw regexes: `*` matches one or more characters, `#` matches digits (`2.#` → `2.100`, `2.120`), `?` matches a single character, and comma-separated lists match explicit subsets (`releases:2.100,2.120,2.140`). Slash-delimited PCRE regexes remain supported as a power-user fallback. A nested roadmap uses its own pattern only when that task is opened as the board. A task's release is those matching tags; several tags are allowed and the earliest one places the card. Moving a task removes only tags matching the active pattern.
- The current release is the matching tag on the roadmap task being viewed. Lower tags are past, the next higher tag is the next release, and later tags are future. The trigger line is not printed on the board.
- Task effort is a Maniphest custom field, resolved in order: explicit `days:some.field` on the trigger line → site-wide config `roadmap.days-field` → auto-detected field whose key or name contains `fibonacci` (`roadmap.fibonacci`, label "Fibonacci days").
- A release budget is the custom field whose key contains `capacity` on that project (`roadmap.capacity`).
- Deadlines are the custom field whose key contains `deadline` or `due`.
- `out/roadmap.html` is a generated snapshot. The Phabricator task is the source of truth. The generator omits edit code unless `--edit` is passed. With `--edit`, the file contains the Conduit token and saves through `maniphest.edit`. The board inside Phabricator keeps using the application API and does not put a token in the page.

## Consequences

Dragging a card writes a normal Maniphest parent edge and project tags. Anyone who can edit the task can change the board. A nested task that itself contains `RoadmapPhabricatorRender` is included in the parent board and can also be opened as its own roadmap.

There is no schema change. Install by copying the extension classes into `phabricator/src/extensions/` and the `lib` directory to `phabricator/src/extensions/roadmap-lib/`. Phabricator loads every PHP file under `src/extensions/` on each request, so those files must parse. The board reads tasks the viewer can already see.

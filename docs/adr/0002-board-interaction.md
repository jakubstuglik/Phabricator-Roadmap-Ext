# ADR 0002: How the board is edited and folded

## Status

Accepted

## Context

The board has to stay readable with many nested tasks, and a drag has to make an obvious edit. Browser prompts are not acceptable. Phabricator dialogs are.

## Decision

- On every fresh load, the board starts in **First level** (same-release subtasks folded), with past release columns folded and **Open only** enabled on every release band (including folded past releases when opened). Unfold all opens the other columns and the nested tasks. It leaves past releases folded. Open a past release with the arrow on that column. Folding or unfolding a release animates the band width and its height. Enlarging the board, and shrinking it again, keeps the folds and filters already set. A folded release is a 40px rail: the name reads upward, the unfold arrow stays, and an open count shows when work is still open. Unfolding restores the full column width. Past columns are a cool slate, not a warm brown.
- The left edge of a card is a priority rail. A more severe priority is wider and hotter: Unbreak Now, Needs Triage, High, Normal, Low, Wishlist.
- Dropping a card onto another task tile makes it a subtask of that tile. Dropping between tiles (or anywhere on an open release column outside a tile) places it at the top level of that release band with the roadmap task as its parent. Dropping onto a folded release rail keeps an existing parent from another release (or uses the roadmap task when the parent is in the same release).
- Closed task titles are struck through and grey.
- A task that is itself a roadmap gets a blue rail and a filled "Roadmap" badge, not only small text.
- Columns grow with nesting depth. The current release and the next release are wider than the others.
- The frame scrolls horizontally and vertically. It does not clip the columns. Clicking an id on a tile scrolls until the whole tile is inside the frame, below the sticky column header, and flashes the tile, including the priority rail.
- A card is indented only when its parent is in the same release. A parent in another release stays flush left. Folding a card hides only that same-release nest. A child in another release stays on its own column.
- The current release is green. Future releases are blue. Past releases are a cool slate.
- A parent in another release stays on the left of the tile's chain. The id of the tile itself is framed. Direct subtasks in another release are a comma-separated list after it, sorted by release and then by task number. They are siblings, not a chain. A subtask in the same release is only the indented tile, and its own children are listed on that tile. Clicking any other id scrolls that tile into view, across and down, and flashes it. If the target task is closed and its release band has Open only active, clicking the id switches that band to Show all first so the closed tile becomes visible. It does not open that task's own subtasks. If the tile is nested in its release, only the parents above it in that same release are opened. A curved arrow is drawn only when the two releases have no open release between them. A folded release does not count as between them. The arrowhead tip meets the child tile, and the stroke stops one arrowhead length before that tip. Release bands are separated by a thin grey dashed line.
- A task the viewer cannot see is still a tile: its number, and the title LOCKED. The real title, priority, and projects are not loaded, and its children are not crawled.
- Each visible task tile displays its assigned owner's username next to the avatar, or `(none)` when unassigned.
- A release column appears only when some task on this board carries that tag.
- The drag placeholder is the same height as the card being dragged. Hovering directly over another task tile shows that placeholder indented with a nesting guide line (even when the tile has no subtasks yet) so subtask drops are clearly distinguishable from top-level drops. Hovering between tiles or elsewhere in an open release band shows the placeholder flush-left at the top level and sets the roadmap task as parent on drop. A drop on the tile's own descendants is ignored.
- While dragging, a floating hint follows the cursor (`Right-click, Ctrl, or Esc to cancel`). Right-clicking, pressing `Ctrl`, or pressing `Esc` cancels the drag immediately, clears the placeholder and drop highlight, suppresses any stray context menu, and ignores subsequent drop release.
- Dropping a card on another card makes it a subtask of that card, unfolding any folded parent chain all the way to the dropped tile and flashing it. A dashed placeholder shows the landing spot.
- Dropping the placeholder on the main level of a column (between tiles or in open space) makes the roadmap task the parent, so the card lands at top level for that release band. The column sets the release tag.
- A card cannot be dropped onto itself or onto one of its own subtasks.
- Context menus are strictly scoped to what was clicked:
  - Right-clicking a **release band** (away from a tile) offers **Set Fibonacci days** (sets that release project's capacity budget) and **Add task** (opens Phabricator's full native Create Task form with the roadmap root task as Parent Task and that release band pre-selected in Tags).
  - Right-clicking a **task tile** offers **Set release**, **Edit task**, **Set Fibonacci days** (sets that task's own Fibonacci days field, even if the task has no release tag), **Add subtask** (opens Phabricator's full native Create Task form with that tile's task as Parent Task and its release pre-selected in Tags), **Close**, **Close as duplicate**, and **Open Tnnn**.
- Inside Phabricator, **Add task** / **Add subtask** and **Set Fibonacci days** open native Phabricator dialogs via `JX.Workflow` without navigating away from the roadmap page; saving reloads the board while keeping all folds (and scrolls to and flashes a newly created task). **Edit task** opens the Maniphest edit page in its own window; saving or closing that window reloads the board with folds intact, opening and flashing the tile if its release changed. **Set release** is an inline picker inside the board that moves the task without reloading the page. In standalone `--edit` HTML, **Add task** / **Add subtask** and **Edit task** open Phabricator's full native Create/Edit Task pages with parent and release pre-filled, and **Set Fibonacci days** uses a styled in-board modal saving via Conduit (`project.edit` for release bands, `maniphest.edit` for task tiles). A release with no open tasks shows a grey circle with a white 0. Task numbers are links that open in a new tab.
- Fold, unfold, and the First level / Unfold all buttons animate the height of the block. They do not jump.
- On a roadmap task's own Phabricator page, non-comment timeline operations (`.phui-timeline-minor-event` such as subtask additions/removals and tag changes) are folded into collapsible `Show N history updates` bars in chronological order. Task comments (`.phui-timeline-major-event`) remain visible and untouched.

## Consequences

Main-level drops stay inside the roadmap because the parent becomes the roadmap task. They do not become parentless tasks that would disappear from the board.

# ADR 0002: How the board is edited and folded

## Status

Accepted

## Context

The board has to stay readable with many nested tasks, and a drag has to make an obvious edit. Browser prompts are not acceptable. Phabricator dialogs are.

## Decision

- Past release columns start folded on every fresh load. Unfold all does not open them. Only that column's own arrow does, or a click on its id in a chain. Folding or unfolding a release animates the band width and its height. Enlarging the board, and shrinking it again, keeps the folds already set. A folded release is a 40px rail: the name reads upward, the unfold arrow stays, and an open count shows when work is still open. Unfolding restores the full column width. Past columns are a cool slate, not a warm brown.
- The left edge of a card is a priority rail. A more severe priority is wider and hotter: Unbreak Now, Needs Triage, High, Normal, Low, Wishlist.
- Dragging a card whose parent sits in another release does not clear that parent. A drop on a tile, or in the strip just under that tile, makes the card a subtask of that tile. A drop on the open column, outside every tile, clears a parent only when that parent is already in the same release.
- Closed task titles are struck through and grey.
- A task that is itself a roadmap gets a blue rail and a filled "Roadmap" badge, not only small text.
- Columns grow with nesting depth. The current release and the next release are wider than the others.
- The frame scrolls horizontally and vertically. It does not clip the columns. Clicking an id on a tile scrolls until the whole tile is inside the frame, below the sticky column header, and flashes the tile, including the priority rail.
- A card is indented only when its parent is in the same release. A parent in another release stays flush left. Folding a card hides only that same-release nest. A child in another release stays on its own column.
- The current release is green. Future releases are blue. Past releases are a cool slate.
- A parent in another release stays on the left of the tile's chain. The id of the tile itself is framed. Direct subtasks in another release are a comma-separated list after it, sorted by release and then by task number. They are siblings, not a chain. A subtask in the same release is only the indented tile, and its own children are listed on that tile. Clicking any other id scrolls that tile into view, across and down, and flashes it. It does not open that task's own subtasks. If the tile is nested in its release, only the parents above it in that same release are opened. A curved arrow is drawn only when the two releases have no open release between them. A folded release does not count as between them. The arrowhead tip meets the child tile, and the stroke stops one arrowhead length before that tip. Release bands are separated by a thin grey dashed line.
- A task the viewer cannot see is still a tile: its number, and the title LOCKED. The real title, priority, and projects are not loaded, and its children are not crawled.
- A release column appears only when some task on this board carries that tag.
- The drag placeholder is the same height as the card being dragged. Hovering a tile shows that placeholder in the tile's subtask list. Hovering a column outside any tile shows it at the main level. A drop on the tile's own descendants is ignored.
- Dropping a card on another card makes it a subtask of that card. A dashed placeholder shows the landing spot.
- Dropping the placeholder on the main level of a column, outside any task's subtask nest, makes the roadmap task the parent, so the card is no longer nested under a work item. The column sets the release tag.
- A card cannot be dropped onto itself or onto one of its own subtasks.
- "Add task" and "Set Fibonacci days" open Phabricator dialogs. "Edit task" opens the Maniphest edit page in its own window. The roadmap page stays in place. When the edit is saved, or that window is closed, the board reloads and the folds stay as they were. If that edit moved the task into a release that was folded, that release opens, the board scrolls to the tile, and the tile flashes. "Set release" is a list inside the board. Choosing a different release moves the task without reloading the page. The folds stay as they were, except the release the task moved into, which opens. The board scrolls to that tile and flashes it. A release with no open tasks shows a grey circle with a white 0. Task numbers are links that open in a new tab.
- Fold, unfold, and the First level / Unfold all buttons animate the height of the block. They do not jump.

## Consequences

Main-level drops stay inside the roadmap because the parent becomes the roadmap task. They do not become parentless tasks that would disappear from the board.

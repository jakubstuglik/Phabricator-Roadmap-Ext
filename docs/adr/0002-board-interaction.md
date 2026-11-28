# ADR 0002: How the board is edited and folded

## Status

Accepted

## Context

The board has to stay readable with many nested tasks, and a drag has to make an obvious edit. Browser prompts are not acceptable. Phabricator dialogs are.

## Decision

- Past release columns start folded. The header keeps an unfold arrow. If that release still has an open task, the header shows an amber count even while folded.
- Closed task titles are struck through and grey.
- A task that is itself a roadmap gets a blue rail and a filled "Roadmap" badge, not only small text.
- Columns grow with nesting depth. The current release and the next release are wider than the others.
- The frame scrolls horizontally. It does not clip the columns.
- Dropping a card on another card makes it a subtask of that card. A dashed placeholder shows the landing spot.
- Dropping the placeholder on the main level of a column, outside any task's subtask nest, makes the roadmap task the parent, so the card is no longer nested under a work item. The column sets the release tag.
- A card cannot be dropped onto itself or onto one of its own subtasks.
- "Add task" and "Set Fibonacci days" open Phabricator dialogs. Task numbers are links that open in a new tab.
- Fold, unfold, and the First level / Unfold all buttons animate the height of the block. They do not jump.

## Consequences

Main-level drops stay inside the roadmap because the parent becomes the roadmap task. They do not become parentless tasks that would disappear from the board.

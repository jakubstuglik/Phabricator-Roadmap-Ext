# TODO — Planned Features & Fixes

Ideas, enhancements, and follow-up improvements tracked for future releases (both the Phabricator server extension and the Chrome/Chromium extension).

## Planned Features

- [ ] **Broaden roadmap root sources (Project Backlog / Workboard columns):**
  Support rendering a roadmap not only from a single Maniphest task's subtask tree, but also for all tasks inside a Phabricator project backlog or a specific workboard column (e.g. a column's tasks + their subtasks organized across release bands).
- [ ] **Backward cross-release dependency emphasis & drag guardrails:**
  Detect dependency edges that run backwards across release order (when a dependency arrow points from a later release back to an earlier release) and visually emphasize them (e.g. red/dashed warning stroke + badge) so scheduling inversions are immediately obvious. Consider also preventing or warning during drag-and-drop when a move would introduce a backward release dependency.

## Fixes & Polish

*(Add upcoming bug fixes or minor polish items here.)*

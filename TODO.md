# TODO — Planned Features & Fixes

Ideas, enhancements, and follow-up improvements tracked for future releases (both the Phabricator server extension and the Chrome/Chromium extension).

## Planned Features

- [x] **Broaden roadmap root sources (Project Backlog / Workboard columns):**
  Support rendering a roadmap not only from a single Maniphest task's subtask tree, but also for all tasks inside a Phabricator project workboard / backlog (`/roadmap/board/<id>/` in the PHP server extension and inline on `/project/board/<id>/` in the Chrome extension, with dynamic column filter pills, scoped closed-task loading, inline assignment/column changes, `Set parent…`, `Mark as Roadmap`, and `+ New Roadmap`).
- [ ] **Critical Path / Longest Chain Highlighter:**
  One-click toggle that computes the longest open dependency chain (by sum of Fibonacci days) across releases and illuminates the exact chain driving the final ship date.
- [x] **Backward cross-release dependency emphasis & drag guardrails:**
  Detect dependency edges that run backwards across release order (crimson dashed arc wire + `⚠ Back dep` badge + header Risk filter) and warn in real time during drag-and-drop (amber/red placeholder & cursor hint) when a drop would introduce a backward release dependency. *(Optional future toggle: strict hard-block mode.)*

## Fixes & Polish

*(Add upcoming bug fixes or minor polish items here.)*

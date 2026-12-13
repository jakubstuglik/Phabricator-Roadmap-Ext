# TODO — Planned Features & Fixes

Ideas, enhancements, and follow-up improvements tracked for future releases (both the Phabricator server extension and the Chrome/Chromium extension).

## Planned Features

- [ ] **Critical Path / Longest Chain Highlighter:**
  One-click toggle that computes the longest open dependency chain (by sum of effort days/points) across releases and illuminates the exact chain driving the final ship date.
- [ ] **On-Demand Chrome Host Permissions (`optional_host_permissions`):**
  Switch the Chrome extension manifest from broad upfront `host_permissions` (`http://*/*`, `https://*/*`) to `optional_host_permissions` requested per configured Phabricator origin when saving a profile — improving Chrome Web Store review turnaround and Enhanced Safe Browsing trust scoring.
- [ ] **Optional Strict Hard-Block Mode for Backward Dependencies:**
  Add a configurable toggle to block (not just warn on) drag-and-drop moves that would introduce a backward cross-release dependency.
- [ ] **Collapsible `"Older (N)"` Rail for Workboard Past Releases with Open Tasks:**
  Optionally group past releases older than the 2-past window that still contain open tasks behind a single unfoldable `"Older (N)"` section on busy Workboards.

## Recently Completed (v1.4–v1.7)

- [x] **Chrome Web Store publication & API v2 CI/CD auto-publish** (`v1.6.0`–`v1.7.0`, automated via `.github/workflows/chrome-web-store.yml`).
- [x] **Broaden roadmap root sources (Project Backlog / Workboard columns):**
  Full Workboard Roadmap mode (`/roadmap/board/<id>/` in PHP and inline overlay on `/project/board/<id>/` & `/project/view/<id>/` in Chrome) with dynamic column filter pills, auto-loading empty closed columns (`Done (0)` / `Archived (0)`), visible-release scoped `+ Closed` loading, sticky loading spinner, inline assignment/status/priority/column changes, `Set parent…`, `Mark as Roadmap`, and `+ New Roadmap`.
- [x] **Custom status badges, 2-click Status & Priority pickers, and soft-closed ("Done-for-Planning") statuses:**
  Live status pills + 2-click inline Status popover (with 1-click soft-closed toggle in Chrome extension mode), top-left card priority button + `Set priority` context menu item, `roadmap.done-statuses` parity, and global `Show all` / `Open only` toolbar toggle.
- [x] **Backward cross-release dependency emphasis & drag guardrails:**
  Aligned blocking direction (`Subtask → Parent`) and breadcrumb flow (`Prerequisite → [Self] → Dependent`), crimson dashed arc wire + `⚠ Back dep` badge + header Risk filter, and live drag-and-drop guardrails.
- [x] **Single-task project tags with smart common-tag hiding & release windowing (`[-2, +10]`):**
  Non-release tag pills + `Show common tags (N)` toggle, viewport-clamped `Set release` picker with searchable `Show all releases`, and fast prefix-filtered `project.search`.
- [x] **Tag-triggered roadmaps, built-in Maniphest Points fallback, token-free Settings Export/Import, and Chrome → Phabricator Server migration wizard.**

## Fixes & Polish

*(Add upcoming bug fixes or minor polish items here.)*

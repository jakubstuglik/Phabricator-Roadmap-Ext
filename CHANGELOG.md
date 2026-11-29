# Changelog

All notable changes to `Phabricator-Roadmap-Ext` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-11-29

### Added
- **Phabricator Server Extension (`extension/`, `lib/`):**
  - Zero-schema, zero-core-edit Maniphest Remarkup trigger (`RoadmapPhabricatorRender`) with simple release wildcard patterns (`releases:2.#`, `releases:Sprint-*`, comma lists, quoted spaces, legacy `/regex/`), site-wide config options (`roadmap.release-pattern` defaulting to `Sprint-*`, `roadmap.days-field`), and pure `markupText()` safe under `markup_cache` and live Edit Previews.
  - Release bands with past/current/future color coding, open-task counters, capacity progress bars, priority rails, assignee labels, `LOCKED` tiles for restricted tasks, cross-release breadcrumb chains, and curved dependency arrows.
  - Fresh-load defaults: **First level** nesting, past releases folded into 40px rails, and **Open only** enabled across all release bands.
  - Full interactive editing: drag-and-drop across releases and onto tiles (with `36px` indented subtask placeholder + nesting guide line, flush-left top-level between-tile drops, external-parent preservation, unfold-to-dropped-tile, and cursor-following `Right-click, Ctrl, or Esc to cancel` hint).
  - Context-scoped menus for task tiles and release bands opening native Phabricator `JX.Workflow` dialogs (`Add task`, `Add subtask`, `Set Fibonacci days`, `Close as duplicate`), inline `Set release`, and `Edit task` with fold-preserving reload.
  - In-place **Enlarge** overlay and **F11** browser fullscreen mode keeping native Phabricator dialogs visible on top (`z-index: 9` < `10–21`).
  - Automatic hiding of the stock Related Objects task graph and collapsible folding of non-comment timeline history (`▸ Show N history updates`) on roadmap task pages.
- **Standalone HTML Export (`bin/roadmap.php`):**
  - Self-contained offline **view-only** HTML snapshots (stripping all `//<edit>` blocks and tokens, labeled `Static · Generated YYYY-MM-DD HH:MM` in `<title>` and header) and `--edit` HTML snapshots via Conduit.
- **Chrome / Chromium Extension (`chrome-extension/`, Manifest V3):**
  - Live client-side roadmap embedding directly inside stock Phabricator task pages via the Conduit API — zero server-side Phabricator installation required.
  - Reuses the exact shared board UI (`lib/roadmap.js` + `lib/roadmap.css`) and automatically steps aside if the server extension already rendered the board.
  - Multi-URL Phabricator profile manager (`options.html`) with Conduit connection testing (`user.whoami`) and multiple release patterns per URL (auto-selecting the pattern matching each task tree).
  - Toolbar popup (`popup.html`) with a per-task **"Render roadmap"** toggle switch (renders any epic inline even without a `RoadmapPhabricatorRender` line in the task description), release-pattern override selector, and live refresh.
  - Phabricator-styled in-board **Create Task / Subtask** dialog (with live Conduit user list, priority, release, Fibonacci days, description), **Set Fibonacci days** (task & release capacity), Enlarge, and `F11` browser fullscreen.
- **Automated Test Suite & Release Packaging (`tests/`, `scripts/package.py`):**
  - PHP 5.6 syntax lint, full + view-only JS syntax checks, vendor-sync check, PHP unit tests, JS unit tests, live Docker Phabricator integration tests, and headless Playwright E2E tests for standalone HTML, embedded Phabricator, and the MV3 Chrome extension.
  - Release bundler (`scripts/package.py`) and GitHub Actions workflow (`.github/workflows/release.yml`) producing `phabricator-roadmap-ext-vX.Y.Z.zip` and `phabricator-roadmap-chrome-vX.Y.Z.zip`.

# Privacy Policy — Phabricator Roadmap Chrome Extension

**Effective date:** 2026-12-07

**Phabricator Roadmap** is an open-source browser extension that embeds interactive release roadmap boards inside user-configured Phabricator installations using Phabricator's Conduit API.

## What Data the Extension Stores

All configuration data is stored **locally in your browser** using `chrome.storage.local`:

- Phabricator instance base URL(s) and profile display names you enter in Settings
- Your Phabricator Conduit API token(s)
- Your release tag patterns, roadmap tags, effort field preference, done-for-planning statuses, pinned task/board preferences, and optional local release capacity budgets

## How Data Is Used & Transmitted

- **Direct Phabricator communication only:** Your Conduit API token is sent **exclusively** from the extension's background service worker to the exact Phabricator base URL(s) you explicitly configured in Settings, solely to read and update tasks, projects, and workboards that you interact with.
- **No external servers or analytics:** This extension does **not** transmit your API tokens, Phabricator task data, browsing history, or usage telemetry to the developer or any third party.
- **No ads, no tracking, no data sale:** We do not collect, sell, rent, or share any user data.
- **Token-free Settings Export:** The optional **Export Settings JSON** feature explicitly omits Conduit API tokens from exported files.

## Data Retention & Deletion

Because all data lives locally inside Chrome's extension storage, you can inspect, edit, or delete profiles at any time from the extension's **Settings** page, or remove all stored data completely by uninstalling the extension.

## Contact & Source Code

Full source code is publicly auditable at:
<https://github.com/jakubstuglik/Phabricator-Roadmap-Ext>

For privacy questions or issues, please open an issue on GitHub:
<https://github.com/jakubstuglik/Phabricator-Roadmap-Ext/issues>

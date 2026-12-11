# Chrome Web Store Publishing Guide — Phabricator Roadmap

This directory contains everything needed to publish **Phabricator Roadmap** to the Chrome Web Store and receive automatic / 1-click updates in Chrome.

## Included Store Assets

| Asset | File | Spec |
|---|---|---|
| Store Icon | `chrome-extension/icons/icon128.png` | 128×128 PNG |
| Small Promo Tile | `docs/chrome-web-store/promo-small-440x280.png` | 440×280 RGB PNG (no alpha) |
| Screenshot 1 (Task Roadmap) | `docs/chrome-web-store/screenshot-1-task-roadmap.png` | 1280×800 RGB PNG (no alpha) |
| Screenshot 2 (Workboard Roadmap) | `docs/chrome-web-store/screenshot-2-workboard-roadmap.png` | 1280×800 RGB PNG (no alpha) |
| Screenshot 3 (Settings & Migration) | `docs/chrome-web-store/screenshot-3-settings.png` | 1280×800 RGB PNG (no alpha) |
| Upload ZIP | `dist/phabricator-roadmap-chrome-v<X.Y.Z>.zip` | Built via `python scripts/package.py --version X.Y.Z` |
| Privacy Policy | `PRIVACY.md` | `https://github.com/jakubstuglik/Phabricator-Roadmap-Ext/blob/main/PRIVACY.md` |

---

## Step-by-Step First Publish Walkthrough

### Step 1 — Register Chrome Web Store Developer Account (one-time)
1. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Sign in with your Google account and pay the one-time **$5 USD** developer registration fee.
3. Under **Account**, fill in your contact email and verify it (required before you can submit).

### Step 2 — Build & Upload the Extension ZIP
1. Build the release ZIP locally (with `manifest.json` at the archive root):
   ```powershell
   python scripts/package.py --version 1.6.0
   ```
2. In the Developer Dashboard, click **+ New Item** and upload `dist/phabricator-roadmap-chrome-v1.6.0.zip`.

### Step 3 — Store Listing Tab (Copy-Paste)
- **Title:** `Phabricator Roadmap`
- **Summary (120 / 132 chars):**
  ```
  Embeds interactive release roadmap boards inside Phabricator tasks and Workboards via Conduit API — zero server install.
  ```
- **Description:**
  ```
  Turn any Phabricator Maniphest epic or Project Workboard into an interactive release roadmap board — directly inside Phabricator with zero server-side installation required.

  KEY FEATURES
  • Release Columns & Drag-and-Drop Planning: Group tasks automatically by release project tags (e.g. Sprint-*, 2.#, or custom wildcards/regex) with past/current/future windowing, inline effort estimation (Fibonacci custom field or built-in Points), and release capacity bars.
  • Live Dependency Arrows & Backward-Dependency Alerts: Visualize cross-release subtask → parent blocking relationships with live drag guardrails and automatic risk warnings when an open prerequisite is scheduled later than its dependent parent.
  • Project Workboard Roadmap Mode: Add a "Roadmap View" button to any Phabricator Workboard (/project/board/<id>/ and /project/view/<id>/) with column filtering, Unplanned backlog triage, and sub-roadmap links.
  • Custom Statuses & Done-for-Planning: Displays your Phabricator instance's custom statuses with a 2-click inline status picker and configurable soft-closed statuses (e.g. todeploy, qa) excluded from carryover and spillover alerts.
  • Team & Migration Ready: Export/Import token-free settings JSON for teammates, and migrate locally pinned roadmaps and configs cleanly if your team later installs the companion Phabricator PHP server extension.

  PRIVACY & SECURITY
  • 100% client-side: communicates directly with the Phabricator URL(s) you configure in Settings via Phabricator's Conduit API.
  • Conduit API tokens are stored locally in chrome.storage.local and are never transmitted to any third party.
  • Open-source: https://github.com/jakubstuglik/Phabricator-Roadmap-Ext
  ```
- **Category:** `Developer Tools` (or `Productivity`)
- **Language:** `English`
- **Store Icon:** upload `chrome-extension/icons/icon128.png`
- **Screenshots:** upload `screenshot-1-task-roadmap.png`, `screenshot-2-workboard-roadmap.png`, `screenshot-3-settings.png`
- **Small Promo Tile (optional but recommended):** upload `promo-small-440x280.png`
- **Official URL / Homepage URL:** `https://github.com/jakubstuglik/Phabricator-Roadmap-Ext`
- **Support URL:** `https://github.com/jakubstuglik/Phabricator-Roadmap-Ext/issues`

### Step 4 — Privacy Practices Tab (Copy-Paste)

- **Single Purpose Description:**
  ```
  Renders interactive release roadmap boards inside user-configured Phabricator Maniphest task pages and Project Workboards using Phabricator's Conduit API.
  ```
- **`storage` Justification:**
  ```
  Stores user-configured Phabricator instance profiles (base URL, Conduit API token, release tag patterns, effort field, soft-closed statuses), locally pinned roadmap tasks/boards, and optional local release capacity budgets inside chrome.storage.local.
  ```
- **`scripting` Justification:**
  ```
  Dynamically registers and injects the content script exclusively on the specific Phabricator origin(s) configured by the user in Extension Settings so roadmap boards render inline on Maniphest tasks and Project Workboards.
  ```
- **`tabs` Justification:**
  ```
  Reads the active tab's URL in the extension popup to detect whether the user is viewing a Phabricator task or Workboard on a configured instance, and notifies open configured Phabricator tabs to refresh when profile settings or pin toggles change.
  ```
- **Host Permissions (`http://*/*`, `https://*/*`) Justification:**
  ```
  Phabricator is a self-hosted web application deployed on arbitrary private or corporate domains that cannot be enumerated at build time. Broad host permissions allow the user to add their own Phabricator URL(s) in Settings; the extension only injects scripts into and sends Conduit API requests to origins explicitly saved by the user.
  ```
- **Are you using remote code?** Select **No, I am not using remote code.** (All JS/CSS is bundled inside the extension package.)
- **Data Usage Certification:**
  - Tick **Authentication information** (because the user enters a Conduit API token stored in `chrome.storage.local` to authenticate directly to their Phabricator server) — or check Google's latest wording; note in the privacy policy that it is stored strictly locally and never collected by the developer.
  - Tick all three compliance certifications (no sale to third parties, no unrelated use, no creditworthiness/lending use).
- **Privacy Policy URL:**
  ```
  https://github.com/jakubstuglik/Phabricator-Roadmap-Ext/blob/main/PRIVACY.md
  ```

### Step 5 — Distribution Tab
- Choose **Visibility**:
  - **Public** — anyone can find and install it on the Chrome Web Store, OR
  - **Unlisted** — hidden from search; only people with your direct store link can install it (great while testing internally; you can switch to Public anytime).
- **Pricing:** Free
- Click **Submit for Review**.
  - First submission usually takes 1–3 business days; subsequent version updates typically clear review in a few hours.
  - Once installed from the Chrome Web Store, Chrome auto-updates it in the background (or 1-click **Update** in `chrome://extensions`).

---

## Optional: Automating Future Updates via GitHub Actions (Chrome Web Store API v2)

Once your extension is published once, you can enable automatic uploads on every `v*.*.*` git tag using `.github/workflows/chrome-web-store.yml` (using **Chrome Web Store API v2** + a Google Cloud Service Account — no expiring OAuth refresh tokens):

1. In [Google Cloud Console](https://console.cloud.google.com/), create (or select) a project and enable **Chrome Web Store API**.
2. Go to **IAM & Admin → Service Accounts → + Create Service Account** (e.g. `cws-publisher`), copy its email (`...@...iam.gserviceaccount.com`), open the **Keys** tab → **Add Key → Create new key → JSON** and download the JSON file.
3. In the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → **Account**:
   - Copy your **Publisher ID** (UUID shown on the Account page).
   - Add your service account email under **API access / Service account** and save.
   - Copy your **32-character Extension ID** from the extension's Dashboard URL.
4. In your GitHub repo **Settings → Secrets and variables → Actions**, add these **3 secrets**:
   - `CWS_PUBLISHER_ID` — your Publisher ID from the Account page
   - `CWS_EXTENSION_ID` — your 32-character Extension ID
   - `CWS_SERVICE_ACCOUNT_JSON` — the full contents of the downloaded Service Account JSON key file
5. Push a version tag (`git tag v1.7.0 && git push --tags`) or trigger **Actions → Publish Chrome Extension to Chrome Web Store** manually (`workflow_dispatch`).

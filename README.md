<p align="center">
  <img src="docs/banner.jpg" alt="Group Tabs by Domain banner" width="100%" />
</p>

<h1 align="center">Group Tabs by Domain</h1>

<p align="center">
  A lightweight, zero-dependency Chrome extension (Manifest V3) that organizes your open tabs into separate browser windows grouped by domain.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-2563eb?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Vanilla-JavaScript-f59e0b?style=flat-square" alt="Vanilla JavaScript" />
  <img src="https://img.shields.io/badge/Dependencies-0-10b981?style=flat-square" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/Chrome-Extension-4285f4?style=flat-square" alt="Chrome Extension" />
</p>

---

## How It Works

<p align="center">
  <img src="docs/workflow.jpg" alt="Three-step workflow: Pick your options, confirm preview, organized windows" width="100%" />
</p>

1. **Pick your options** in the toolbar popup (preferences are saved automatically).
2. **Review the confirmation preview** showing exactly how many windows will be created and how many tabs belong to each domain.
3. **Confirm** to organize your tabs into clean, dedicated browser windows per domain.

---

## Features

| Capability | Behavior |
| --- | --- |
| **Window Scope** | Selectable: **Current window** or **All windows**. |
| **Domain Grouping** | Groups tabs by exact domain (`hostname`), preserving original tab order. |
| **Single-Tab Domains** | Selectable: **Group together** in one shared window or open each in a **standalone window**. |
| **Existing Tab Groups** | Selectable: **Keep tab groups together** (untouched) or **Split tab groups by domain**. |
| **Special & Internal URLs** | `chrome://`, `chrome-extension://`, `file://`, `about:blank`, etc. are always grouped together. |
| **Pinned Tabs** | Never modified — always left untouched in their original windows. |
| **Incognito Windows** | Always ignored. |
| **Confirmation Dialog** | Preview all target domain windows before any tab is moved. |
| **Automatic Dark Mode** | Adapts natively to your OS/Chrome light or dark theme. |

---

## Installation (Load Unpacked in Chrome)

1. Clone this repository:
   ```bash
   git clone https://github.com/JoseTomasTocino/GroupTabsByDomain.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the cloned `GroupTabsByDomain` directory.
5. Pin **Group Tabs by Domain** in your Chrome toolbar and click the icon to get started.

---

## Permissions

This extension uses the smallest set of permissions required and makes **zero** network requests:

- `tabs` — Read tab URLs/group membership and move tabs into domain windows.
- `storage` — Remember your preferred popup options locally.

---

## Project Structure

The codebase separates pure planning logic from Chrome API execution so future grouping modes (such as native Chrome Tab Groups) can be added cleanly:

```text
GroupTabsByDomain/
├── manifest.json                 # Manifest V3 configuration
├── icons/                        # Extension icons (16, 48, 128px)
├── docs/                         # README visual assets
├── src/
│   ├── background.js             # MV3 service worker (preview & execution)
│   ├── core/
│   │   ├── constants.js          # Shared constants & defaults
│   │   ├── domainClassifier.js   # URL -> domain / special page classification
│   │   └── groupingPlanner.js    # Pure deterministic grouping planner
│   ├── strategies/
│   │   └── windowStrategy.js     # Window-based execution strategy
│   └── popup/
│       ├── popup.html            # Popup UI + native <dialog> confirmation
│       ├── popup.css             # Responsive light/dark theme styling
│       └── popup.js              # Popup state, preview & messaging
└── tests/
    └── groupingPlanner.test.js   # Unit tests (Node.js built-in test runner)
```

---

## Running Tests

Requires Node.js 18+ (no `npm install` needed):

```bash
npm test
```

---

## Roadmap

- [ ] Optional grouping mode using native Chrome Tab Groups (`chrome.tabGroups`) in addition to browser windows.
- [ ] Optional subdomain collapsing (e.g., grouping `mail.google.com` and `docs.google.com` under `google.com`).

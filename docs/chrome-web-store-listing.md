# Chrome Web Store Publishing Checklist & Listing Copy

This document contains everything required to submit **TabPilot** to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).

---

## 1. Upload Package

Run `./scripts/package.sh` (or download from GitHub Releases) to get `dist/tabpilot-v1.0.0.zip`.

---

## 2. Store Listing Details

- **Name:** `TabPilot — Smart Tab Grouping & Auto-Collapse`
- **Summary (≤132 chars):**  
  `Hybrid local rules + cloud LLM Chrome tab organizer. Auto-group, smart-rename, and auto-collapse tab groups to keep Chrome clean.`
- **Category:** `Productivity` (or `Workflow & Planning`)
- **Language:** `English` (with Chinese UI built in)
- **Homepage URL:** `https://github.com/Huangsu1178/tabpilot`
- **Support URL:** `https://github.com/Huangsu1178/tabpilot/issues`
- **Privacy Policy URL:** `https://github.com/Huangsu1178/tabpilot/blob/main/PRIVACY.md`

### Detailed Description (English)

```text
Keep dozens of useful tabs open without drowning in tab clutter.

TabPilot combines instant local rules with optional cloud LLM semantic intelligence to automatically group, rename, and collapse Chrome tab groups.

KEY FEATURES
• Hybrid Grouping Engine: High-frequency domains, URL patterns, and title keywords match locally in milliseconds with zero API cost. Remaining tabs across different websites can be organized by task context using your own cloud LLM API.
• Smart Auto-Collapse: Automatically collapse all other groups whenever you switch into a tab group, collapse non-active groups after organizing, and auto-collapse idle groups after a configurable timeout.
• Optional Memory Saver: Freeze tabs inside idle collapsed groups using Chrome's native tab discard API (skips pinned and audible tabs).
• AI Group Renaming & Preview Mode: Generate concise names for unnamed tab groups, reuse existing groups automatically, and preview AI grouping plans before applying.
• Flexible Cloud LLM Support: Works with DeepSeek, Google Gemini, OpenAI, OpenRouter, and any OpenAI-compatible API endpoint—with automatic model list fetching.
• Privacy First: Zero developer servers or tracking. API keys stay strictly in local browser storage, and URL query parameters (such as tokens) are stripped by default before sending titles/paths to your chosen LLM provider.
```

---

## 3. Privacy & Permission Justifications (Required for CWS Review)

### Single Purpose Description
`Organize, rename, and auto-collapse Chrome browser tab groups using user-configured local rules and optional user-configured cloud LLM APIs.`

### Permission Justifications
- **`tabs`**: Needed to read tab titles and URLs for rule matching and AI grouping, detect active tab switches to auto-collapse inactive groups, and optionally discard idle tabs to save memory.
- **`tabGroups`**: Needed to create, reuse, rename, color-code, collapse, and expand native Chrome tab groups.
- **`storage`**: Needed to save user preferences, local grouping rules, and user-provided LLM configuration locally on the device.
- **`alarms`**: Needed to periodically check for idle expanded tab groups and collapse them after the user-configured idle duration.
- **`host_permissions` (`api.deepseek.com`, `api.openai.com`, `generativelanguage.googleapis.com`, `openrouter.ai`) & `optional_host_permissions`**: Needed solely so the user can fetch available model lists and send sanitized tab metadata (titles and query-stripped paths) to their chosen LLM provider when explicitly invoking AI features. Custom endpoints request host permission on demand via `chrome.permissions.request()`.
- **Remote Code:** `No, I am not using remote code.` (All JavaScript is bundled in the extension package.)

### Data Usage Disclosure
- Check: **Web history** (only if CWS considers tab URL/title metadata sent to user-configured LLM APIs as web history — note in explanation that it is opt-in, query-stripped, and sent solely to the user's own LLM endpoint, never to the developer).
- Certify all 3 Limited Use checkboxes:
  - Data is not sold to third parties.
  - Data is not used/transferred for purposes unrelated to the item's single purpose.
  - Data is not used/transferred to determine creditworthiness or for lending purposes.

---

## 4. Store Graphics Included in `store-assets/`

- **Store Icon:** `icons/icon128.png` (128×128 PNG)
- **Small Promo Tile:** `store-assets/promo-small-440x280.png` (440×280 PNG)
- **Promotional Screenshot:** `store-assets/promo-banner-1280x800.png` (1280×800 PNG — you can also add real screenshots of the popup & options pages from your browser for faster review)

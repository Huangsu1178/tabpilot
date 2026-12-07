# TabPilot

![TabPilot Banner](store-assets/promo-banner-1280x800.png)

[![CI](https://github.com/Huangsu1178/tabpilot/actions/workflows/ci.yml/badge.svg)](https://github.com/Huangsu1178/tabpilot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4.svg)](manifest.json)

**Hybrid Local Rules + Cloud LLM Chrome Extension for Automatic Tab Grouping, Smart Renaming, and Auto-Collapsing.**

[简体中文](README.zh-CN.md) · [Privacy Policy](PRIVACY.md) · [Changelog](CHANGELOG.md) · [Chrome Web Store Listing Guide](docs/chrome-web-store-listing.md)

---

## Why TabPilot?

Keeping dozens of long-lived tabs open is common when researching, coding, or reviewing docs—you want to keep them organized in collapsed groups so they stay accessible without cluttering the tab strip.

TabPilot combines two complementary engines in one lightweight, zero-dependency Manifest V3 extension:

1. **Deterministic Local Rules (Instant, Zero Cost)**  
   High-frequency domains, URL patterns/regex, and title keywords (e.g. GitHub, Docs, Figma, AI tools, `localhost`) are grouped locally in milliseconds without calling any external API.
2. **Cloud LLM Semantic Grouping & Renaming (On-Demand)**  
   Remaining tabs across different domains are grouped by *task context* rather than bare hostname. TabPilot reuses existing groups whenever possible, generates short descriptive group titles, and can name your unnamed groups in one click.
3. **Smart Auto-Collapse & Optional Memory Discard**
   - **Focus Mode (Mutually Exclusive Collapse):** Switching into a tab group automatically collapses all other groups in the same window.
   - **Collapse After Organize:** Keeps only the active tab's group expanded after organizing.
   - **Idle Auto-Collapse & Optional Discard:** Automatically collapses groups untouched for N minutes (default: 30) and optionally calls `chrome.tabs.discard()` to free memory while keeping tabs intact.

---

## Features

- **Zero Build Dependencies:** Pure ES Modules Manifest V3 extension—load directly in Chrome or package as a clean zip.
- **Multi-Provider Cloud LLM Support:** Built-in presets for **DeepSeek**, **Google Gemini (Native API)**, **OpenAI**, **OpenRouter**, and any **OpenAI-compatible endpoint** (custom relays, LiteLLM, SiliconFlow, local Ollama `/v1`, etc.).
- **Auto-Fetch Available Models:** Automatically queries `/models` from your configured provider and provides a searchable dropdown picker.
- **Preview Before Apply:** Inspect the AI grouping and rename plan in the popup before modifying a single tab.
- **Privacy First:**
  - API keys are stored exclusively in local `chrome.storage.local` and stripped automatically on config export.
  - URL query strings (`?token=...`, `?code=...`) and hashes are stripped by default before sending metadata to your chosen LLM provider.
  - Uses least-privilege `host_permissions` for official providers plus on-demand `optional_host_permissions` for custom endpoints.

---

## Installation

### Option 1: Install from GitHub Releases / Source (Developer Mode)

1. Download and unzip the latest release from [GitHub Releases](https://github.com/Huangsu1178/tabpilot/releases), or clone this repository:
   ```bash
   git clone https://github.com/Huangsu1178/tabpilot.git
   ```
2. Open `chrome://extensions/` in Chrome.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `tabpilot` folder.
5. Pin **TabPilot** to your Chrome toolbar.

### Option 2: Chrome Web Store

*(Submission package and store listing materials are included in this repo; Chrome Web Store link will be added once published.)*

---

## Configuration

1. Click the **TabPilot** icon in the toolbar and open **Settings (⚙)**.
2. Choose an LLM preset (or enter a custom OpenAI-compatible Base URL) and fill in your **API Key**.
3. Click **Fetch Models (拉取模型)** to load available models, select one, and click **Test Connection (测试连通性)**.
4. Customize auto-collapse timers, idle tab discard, and local matching rules.
5. Click **Save All Settings (保存全部设置)**.

---

## Keyboard Shortcuts

Customize anytime at `chrome://extensions/shortcuts`:

| Action | macOS | Windows / Linux |
| :--- | :--- | :--- |
| Hybrid Rule + AI Organize & Collapse | `Option + Shift + G` | `Alt + Shift + G` |
| Collapse All Other Groups | `Option + Shift + C` | `Alt + Shift + C` |
| Organize with Local Rules Only | `Option + Shift + R` | `Alt + Shift + R` |

---

## Development & Packaging

Requires Node.js >= 20 (used only for running tests and syntax checks; the extension itself has zero runtime dependencies).

```bash
# Run unit tests
node --test tests/core.test.mjs

# Build a clean Chrome Web Store upload package in dist/
./scripts/package.sh
```

### Project Structure

```text
├── manifest.json          # Chrome Manifest V3 definition
├── background.js          # Service worker: event listeners, alarms, shortcuts, messaging
├── popup.html / .css / .js    # Toolbar popup UI with preview mode & quick toggles
├── options.html / .css / .js  # Full settings UI (LLM presets, model fetcher, rules editor)
├── lib/
│   ├── defaults.js        # Default config, presets, and built-in rules
│   ├── rules.js           # Deterministic rule engine & URL sanitizer
│   ├── llm.js             # OpenAI-compatible & Gemini native API client + JSON parser
│   └── grouper.js         # Chrome tabs / tabGroups executor
├── icons/                 # Extension icons (16 / 48 / 128 px)
├── scripts/package.sh     # Packaging script for Chrome Web Store & Releases
└── tests/core.test.mjs    # Node built-in unit tests
```

---

## Privacy & Security

TabPilot does **not** operate any backend server, telemetry, or analytics. See [PRIVACY.md](PRIVACY.md) for the full privacy policy.

## License

Released under the [MIT License](LICENSE).

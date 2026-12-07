# Privacy Policy for TabPilot

**Last Updated:** 2026-12-07

TabPilot ("the Extension") is an open-source Chrome extension designed to help you organize, rename, and collapse browser tab groups. Your privacy is a core design principle of this extension.

## 1. Data We Do NOT Collect

- TabPilot does **not** operate any developer-owned backend servers.
- TabPilot does **not** collect, store, sell, or transmit analytics, telemetry, browsing history, or personal identifiers to the developer or any third-party advertising/tracking service.

## 2. Local Storage Only

All extension settings—including your local grouping rules, auto-collapse preferences, and your cloud LLM API key—are stored exclusively on your device using Chrome's `chrome.storage.local` API. When you export your configuration to JSON, your API key is automatically stripped for safety.

## 3. Data Sent to Your Chosen Cloud LLM Provider (Opt-In Only)

- Local rule-based grouping, auto-collapsing, and idle tab discarding run **100% locally** inside your browser without making any network requests.
- Network requests are only sent when you explicitly configure an LLM API endpoint and key, and trigger an AI action (such as "AI Organize", "Preview", "AI Rename", "Fetch Models", or "Test Connection").
- When an AI action is triggered, TabPilot sends **only** the minimal metadata required to categorize tabs to **the exact LLM API endpoint you configured**:
  - Tab titles
  - Tab domain names and URL paths (by default, URL query parameters such as `?token=...` and URL fragments `#...` are stripped before transmission)
  - Existing tab group titles and colors
- TabPilot never reads or transmits page DOM contents, cookies, form inputs, or authentication credentials.
- Any data sent to your configured LLM provider (e.g., OpenAI, DeepSeek, Google Gemini, OpenRouter, or a self-hosted endpoint) is governed solely by that provider's own privacy policy.

## 4. Permissions Explanation

- `tabs`: Read tab titles/URLs for rule matching and AI grouping, detect active tab switches for auto-collapse, and optionally discard idle tabs.
- `tabGroups`: Create, update, rename, color, collapse, and expand native Chrome tab groups.
- `storage`: Persist your preferences and local rules on your device.
- `alarms`: Run periodic checks for idle tab group collapsing.
- `host_permissions` / `optional_host_permissions`: Send requests exclusively to the LLM API endpoints you configure.

## 5. Contact

If you have any questions about this Privacy Policy, please open an issue on the GitHub repository:  
https://github.com/Huangsu1178/tabpilot/issues

---

# 隐私政策（简体中文摘要）

1. **零开发者服务器与零统计**：TabPilot 不自建任何后端服务器，不收集、不上传、不出售任何用户浏览数据或使用埋点。
2. **纯本地存储**：您的规则、偏好和云端大模型 API Key 仅保存在本机 `chrome.storage.local`，导出配置时自动清空 API Key。
3. **仅在您主动触发 AI 功能时向您自行配置的接口发送脱敏元数据**：本地规则分组和自动折叠 100% 离线执行；仅当您手动配置了 API Key 并触发 AI 分组/重命名时，才向您指定的服务商发送页面标题与脱敏后的域名/路径（默认自动剥离 `?query` 参数与 `#hash`），绝不读取网页正文、Cookie 或表单内容。

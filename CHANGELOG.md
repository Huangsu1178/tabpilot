# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-07

### Added
- Hybrid tab organizer combining deterministic local rules with cloud LLM semantic grouping.
- Multi-provider cloud LLM support: DeepSeek, Google Gemini (native API), OpenAI, OpenRouter, and custom OpenAI-compatible endpoints.
- Automatic model list fetching via `GET /models` with searchable dropdown selection.
- Preview mode in popup to review AI grouping & rename plans before applying.
- Smart renaming for unnamed tab groups and existing groups.
- Auto-collapse engine: mutually exclusive collapse on tab-group switch, post-organize collapse, and idle auto-collapse with optional `chrome.tabs.discard()` memory saving.
- Privacy protections: local-only API key storage, sanitized config export, URL query/hash stripping before LLM calls, and least-privilege optional host permissions for custom endpoints.
- Keyboard shortcuts (`Alt+Shift+G`, `Alt+Shift+C`, `Alt+Shift+R`).
- Unit test suite (`node --test`) and GitHub Actions CI + release packaging workflow.

# TabPilot — Chrome 智能标签分组、重命名与自动折叠扩展

![TabPilot Banner](store-assets/promo-banner-1280x800.png)

[English](README.md) · [隐私政策](PRIVACY.md) · [更新日志](CHANGELOG.md) · [Chrome 商店上架清单](docs/chrome-web-store-listing.md)

一款零构建依赖的 Chrome Manifest V3 扩展，结合 **本地确定性规则（毫秒级、零 Token）** 与 **云端大模型语义归类（跨域名同主题整理 + 智能短名）**，并内置互斥自动折叠与闲置休眠能力。

---

## 核心特性

1. **规则 + 云端大模型混合分组**
   - 高频固定站点（如 GitHub、协作文档、Figma、AI 工具、localhost 等）优先命中本地规则，毫秒级归组、零消耗。
   - 剩余散落标签交给云端大模型按任务主题归类，自动复用已有分组或新建分组并起 2~5 字简洁短名。
   - 支持 **「预览」模式**：先查看 AI 给出的分组与重命名方案，确认后再一键应用。
2. **多模型支持 + 自动拉取模型列表**
   - 内置 **DeepSeek、Google Gemini（原生 API）、OpenAI、OpenRouter** 以及 **任意 OpenAI 兼容端点**（各类中转网关、硅基流动、本地 Ollama `/v1` 等）。
   - 支持自动调用 `/models` 拉取可用模型并提供下拉选择与搜索补全。
3. **智能重命名**
   - 一键为随手建的无名分组（空标题）自动起短名并配色，或优化当前窗口全部分组名。
4. **自动折叠与可选休眠**
   - **切组自动折叠其他组（互斥折叠）**：标签栏始终只展开当前在看的那一组。
   - **整理后自动折叠非活动组**：一键收清几十个标签页。
   - **闲置自动折叠**：默认超过 30 分钟未访问的展开分组自动折叠，并可选顺带调用 `chrome.tabs.discard()` 冻结后台标签释放内存（跳过发声/固定页，点开即恢复）。
5. **隐私与最小权限**
   - 无任何作者自建后端、无埋点统计；API Key 仅存本机 `chrome.storage.local`，导出配置时自动清空 Key。
   - 发送给大模型前默认剥离 URL 查询参数（`?token=...`）与 hash，仅发送域名、路径和标题。
   - 遵循 Chrome 最小权限原则，自定义 API 域名按需弹窗授权。

---

## 快速安装（开发者模式）

1. 从 [GitHub Releases](https://github.com/Huangsu1178/tabpilot/releases) 下载最新 zip 并解压，或克隆本仓库：
   ```bash
   git clone https://github.com/Huangsu1178/tabpilot.git
   ```
2. Chrome 地址栏打开 `chrome://extensions/`。
3. 打开右上角 **「开发者模式」**。
4. 点击左上角 **「加载已解压的扩展程序」**，选择 `tabpilot` 目录。
5. 将 **TabPilot** 固定在浏览器工具栏。

---

## 配置与使用

1. 点击工具栏 **TabPilot** 图标 → 点右上角 **「⚙ 设置」**。
2. 选择云端模型预设或输入自定义 Base URL，填写 API Key。
3. 点击 **「拉取模型」** 加载模型列表，选择后点击 **「测试连通性」** 验证，再点右上角 **「保存全部设置」**。
4. 常用快捷键（可在 `chrome://extensions/shortcuts` 自定义）：
   - `Option + Shift + G`（Windows：`Alt + Shift + G`）：规则 + AI 一键分组并折叠非活动组
   - `Option + Shift + C`（Windows：`Alt + Shift + C`）：折叠除当前组外的所有分组
   - `Option + Shift + R`（Windows：`Alt + Shift + R`）：仅按本地规则快速分组

---

## 本地测试与打包

```bash
# 运行单元测试
node --test tests/core.test.mjs

# 生成 Chrome Web Store 可直接上传的纯净 zip 包（输出至 dist/）
./scripts/package.sh
```

## 开源协议

基于 [MIT License](LICENSE) 开源。

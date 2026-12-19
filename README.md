# GitHub Copilot 中文版（copilot-zh）

> 非官方项目，与 GitHub, Inc. 无关。本仓库只包含简体中文运行时、词典、安装器与自动化脚本，不包含、不分发 GitHub Copilot 官方程序本体。

为 Windows x64 上的 **GitHub Copilot 桌面版**（Tauri + WebView2）提供简体中文界面：不修改官方 `github.exe`、不破坏 GitHub 数字签名，通过本机回环 WebView2 调试端口（CDP）在运行时注入 DOM 翻译脚本。

中文界面由 `dict/zh-CN.json` 驱动，覆盖精确文本、整句正则、属性（`aria-label` / `placeholder` / `title` / `alt` / `data-tooltip-content`）、属性正则、整句规则与选择器规则，并跳过代码块、输入框、对话正文、Markdown 与用户内容。词典以社区 MIT 许可项目为种子（见[致谢](#许可与致谢)），由 LLM 补齐 1.8.0 缺失文案并统一校对。

## 特性

- 运行时 DOM 翻译：精确文本、整句正则、属性与属性正则、`wholeTexts`、`selectorTexts`、`skipSelectors`；只做整串匹配，不做子串替换，避免误翻译代码与用户内容。
- `MutationObserver` 在 React 绘制前同步翻译增量节点，切换页面、弹窗、错误状态时继续生效；注入脚本持久驻留，刷新/重连后自动重新注入。
- 隐藏启动器（Rust，Windows 子系统无控制台）启动内置 Node 与 `src/launcher.ts`，分配回环随机端口并等待 `http://tauri.localhost`。
- NSIS 简体中文安装器：自动下载官方最新版 GitHub Copilot，校验 `GitHub, Inc.` 数字签名，静默安装官方程序后部署汉化运行时、内置 Node 与开始菜单快捷方式；卸载器只移除汉化运行时，不卸载官方 Copilot。
- 自动化发布：GitHub Actions 跟随上游 `github/app` 版本，下载官方安装包 → 从 `github.exe` 提取 UI 候选文案 → 与词典 diff → 可选调用 LLM（OpenAI 兼容 API）生成译文并二次校对 → 校验词典 → 构建安装包 → 发布 Release `zh-<上游版本>`。

## 安装与卸载

从 [Releases](../../releases) 下载 `copilot-zh-setup-<version>.exe`：

1. **先从系统托盘完全退出 GitHub Copilot**（安装器检测到 `github.exe` 正在运行会中止，不会强制关闭进程）。
2. 运行安装包。安装器会：
   - 从官方源（必要时回退镜像）下载官方 `GitHub-Copilot-windows-x64-setup.exe`，并校验 `GitHub, Inc.` 数字签名；
   - 静默安装官方 GitHub Copilot（默认 `%LOCALAPPDATA%\Programs\GitHub Copilot`）；
   - 部署汉化运行时到 `%LOCALAPPDATA%\Programs\CopilotZh`（运行时的 `src/`、`dict/`、内置 `runtime/node.exe`、`launcher.exe`）；
   - 创建开始菜单快捷方式 `Copilot`。
3. 从开始菜单启动 `Copilot` 即可看到中文界面。

Release 同时提供安装包的 `.sha256` 校验文件与单独的 `zh-CN.json` 词典。下载后可自行校验：

```powershell
Get-FileHash .\copilot-zh-setup-1.8.0.exe -Algorithm SHA256
Get-Content .\copilot-zh-setup-1.8.0.exe.sha256
```

**卸载**：Windows「设置 → 应用 → GitHub Copilot 中文版」，或运行 `%LOCALAPPDATA%\Programs\CopilotZh\uninstall.exe`。卸载只删除 `%LOCALAPPDATA%\Programs\CopilotZh`、快捷方式与相关注册表项，不会卸载官方 GitHub Copilot。

## 使用

- 通过开始菜单快捷方式 `Copilot` 启动（会使用隐藏启动器 + 调试端口）。
- 需要先完全退出已经在运行的 GitHub Copilot（托盘右键退出），再启动中文版。
- 可用环境变量 `COPILOT_APP` 覆盖默认的 `github.exe` 路径进行本地调试。
- 运行时审计报告默认写入 `%TEMP%\copilot-zh-audit.json`（已翻译数量与未翻译运行时文案样本）。

## 工作原理与隐私

- 官方桌面端是闭源 Tauri + WebView2 应用，界面文案硬编码在 `github.exe` 内嵌的 brotli 压缩 JS chunk 中，没有 i18n 框架。
- 启动器设置 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` 启动官方程序，CDP 只绑定 `127.0.0.1`。
- 注入器读取 `dict/zh-CN.json` 与 `src/page/translator.ts`，用 Node 的 `stripTypeScriptTypes` 去掉类型后通过 `Runtime.evaluate` 注入页面，并保持持久 CDP 连接，页面刷新/SPA 切换后重新注入。
- 汉化脚本只在本机运行；不读取、不上传 Copilot 的会话、prompt、工作区内容或任何模型凭据；仓库与安装包不包含本机路径、用户名、会话名、API Key 或模型端点。
- 安装器仅下载官方安装包并校验 `GitHub, Inc.` 签名；本仓库不包含、不再分发官方程序本体。

## 目录结构

```text
.github/workflows/
  release.yml              跟随上游 + LLM 生成/校对 + 构建 + 发布 Release
  ci.yml                   类型检查、词典校验与单测
src/
  cdp.ts                   极简 CDP 客户端（Node 24 内置 WebSocket）
  launcher.ts              定位/启动官方 app、分配端口、等待主目标
  injector.ts              CDP 注入、心跳、审计
  page/translator.ts       页面翻译脚本（UMD/挂 window.__copilotZh，可单测）
  dict-merge.ts            词典补丁合并与冲突检测（--check）
dict/
  zh-CN.json               词典（meta 记录种子出处、版本与计数）
scripts/
  extract-strings.mjs      从 github.exe 扫描 /assets/*.js brotli 并提取候选文案
  translate.mjs            词典 diff → LLM 生成 → 二次校对 → 合并写回
  validate-dict.mjs        词典全量校验
  build-release.ps1        构建 Rust 启动器、收集 Node、NSIS 打包、生成 .sha256
launcher/
  Cargo.toml, src/main.rs  Rust 隐藏启动器（Windows 子系统，MSVC/MSYS 均可编译）
installer/
  setup.nsi                NSIS 简体中文安装器/卸载器
  download-official.ps1    多源下载官方安装包与签名校验
  config.json              官方源与镜像配置
docs/
  translation-style-guide.md 术语表、保留名单、占位符与标点规范
tests/
  dict-validation.test.mjs
  extract-strings.test.mjs
  translator.test.mjs
```

## 本地开发

要求：Windows + Node.js 24+（直接运行 TypeScript，无需构建）、Rust 工具链（Windows 官方 `windows-latest` 预装 MSVC 工具链；本机可使用已安装的 Rust）、NSIS 3.x（`makensis.exe`）。PowerShell 脚本建议使用 PowerShell 7（`pwsh`）。

```powershell
npm ci
npm run check                 # tsc --noEmit
node scripts/validate-dict.mjs
node --test
npm start                     # 或 node src/launcher.ts（会启动本机官方 Copilot）
```

从本机已安装的 `github.exe` 提取候选文案：

```powershell
node scripts/extract-strings.mjs --exe "$env:LOCALAPPDATA\Programs\GitHub Copilot\github.exe" --out dist/candidates.json --include-attrs
```

词典合并冲突检测与补丁合并：

```powershell
node src/dict-merge.ts patch.json --check
node src/dict-merge.ts patch.json --prefer existing
```

构建安装包（产物在 `dist/release/`）：

```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/build-release.ps1 -Version 1.8.0
```

产物：

- `copilot-zh-setup-<version>.exe`：NSIS 安装包；
- `copilot-zh-setup-<version>.exe.sha256`：安装包 SHA-256 sidecar；
- `zh-CN.json`：词典副本。

## 词典与 LLM 翻译

词典 schema 主要字段：

```json
{
  "meta": { "locale": "zh-CN", "appVersion": "1.8.0", "seeds": [], "counts": {} },
  "texts": { "Settings": "设置" },
  "patterns": [{ "pattern": "^(\\d+) sessions?$", "replacement": "$1 个会话" }],
  "attrs": { "placeholder": { "Search...": "搜索…" } },
  "attrPatterns": { "aria-label": [["^Open (.+)$", "打开 $1"]] },
  "wholeTexts": {},
  "selectorTexts": {},
  "skipSelectors": ["pre", "code"]
}
```

- `scripts/extract-strings.mjs`：读取整个 `github.exe`，定位 `/assets/*.js` 并尝试 brotli 解压，提取字符串字面量与（可选）属性候选，使用启发式过滤代码、路径、CSS、MIME、图标/键盘名、vendor bundle、语法高亮与图表引擎等噪声，输出候选 JSON。
- `scripts/translate.mjs`：对比候选与现有词典，只处理新增/缺失项；按批次调用 OpenAI 兼容 `chat/completions`（`LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`），先生成初译，再发送源文+初译做二次校对，合并写回 `dict/zh-CN.json` 并输出 `dist/llm-summary.json`。缺少 Secrets 或 API 失败时只告警并使用现有词典继续，不阻塞发布。
- `scripts/validate-dict.mjs`：校验字段类型、非空译文、占位符（`{0}`/`{name}`/`{{x}}`/`%s` 等）一致、无大小写不敏感重复 key、品牌/保留项不被误译、正则与捕获组引用、`skipSelectors`/`selectorTexts` 选择器合法性以及 `meta.counts` 一致性。
- `docs/translation-style-guide.md`：术语表（Sessions→会话、Canvases→画布、Automations→自动化、Pull requests→拉取请求、Issues→议题、MCP 保留等）、品牌保留名单、占位符与标点规范、UI 简洁性要求与 skip 规则。
- 词典种子与来源、版本与 commit 记录在 `dict/zh-CN.json` 的 `meta.seeds` 中；LLM 校对摘要记录在 `meta.lastTranslate` 与 Release Notes 中。

## GitHub Actions 自动化发布

`.github/workflows/release.yml` 触发方式：

- `schedule`：每日 `0 3 * * *` 跟随 `github/app` 最新 Release；若 `zh-<版本>` 已存在且非 `force`，跳过后续步骤；
- `workflow_dispatch`：输入 `version`（可选，默认解析上游最新 tag）、`force`（强制重建并覆盖已有 Release 资产）、`skip_llm`（跳过 LLM）；
- `push` 到 `main`（限定相关路径）。

工作流在 `windows-latest` 上运行，主要步骤：解析上游版本 → 下载官方安装包（校验上游 SHA-256 digest 与 `GitHub, Inc.` 签名）→ 从安装包取得 `github.exe`（优先 7-Zip 解包，失败时静默安装）→ 提取候选文案 → 若 Secrets 已配置且未设置 `skip_llm` 则运行 LLM 生成+校对 → 校验词典 → 如有变化则提交并回写 `main`（`chore(dict): 适配 GitHub Copilot <version> 的词典更新`）→ 构建 Rust 启动器与 NSIS 安装包 → 发布 GitHub Release `zh-<版本>` 并上传 `copilot-zh-setup-<版本>.exe`、`.sha256`、`zh-CN.json`。

### 配置 Secrets

在仓库 **Settings → Secrets and variables → Actions → New repository secret** 添加：

| Secret | 说明 |
| --- | --- |
| `LLM_BASE_URL` | OpenAI 兼容 API 基址，例如 `https://api.openai.com/v1`（脚本会补全 `/chat/completions`） |
| `LLM_API_KEY` | API Key |
| `LLM_MODEL` | 模型名称，例如 `gpt-4o-mini` 或兼容服务商提供的模型 ID |

未配置 Secrets 或设置 `skip_llm=true` 时，工作流仍会成功完成构建与发布（基于现有词典），并在日志与 Release Notes 中说明 LLM 未运行。

### 配置 Workflow permissions

工作流需要把词典变更提交回 `main` 并创建 Release，因此仓库 **Settings → Actions → General → Workflow permissions** 必须选择 **Read and write permissions**（`default_workflow_permissions=write`）。也可用有权限的凭据执行：

```powershell
gh api -X PUT repos/xinvxueyuan/github-copilot-app/actions/permissions/workflow -f default_workflow_permissions=write
```

若仓库设置为只读，`git push` 与 `gh release create/upload` 会因 `GITHUB_TOKEN` 权限不足而失败。

## 已知限制

- 官方桌面端闭源且没有 i18n 框架，界面文案硬编码在压缩 JS chunk 中；新版本可能新增文案，需要重新提取并补词典或等待 LLM 补齐。
- 只做整串精确匹配与整句正则，不做子串替换；极少数懒加载菜单、toast 或动态拼接文案可能仍显示英文。
- 托盘右键菜单、系统原生对话框由 Tauri/Windows 原生绘制，不在 WebView DOM 中，运行时注入无法翻译。
- 词典以避免误翻译用户内容为先：会话正文、Markdown、代码块、终端、编辑器、输入框内容保持原文。
- 目标平台仅 Windows x64；其他平台不在当前范围。
- 本仓库不包含官方程序本体；安装器在用户机器上联网下载官方安装包，需保持网络可达并能通过 GitHub 签名校验。

## 许可与致谢

本项目代码与文档使用 [MIT](LICENSE) 许可。

运行时注入架构、词典 schema、Rust 隐藏启动器、NSIS 安装器与构建脚本参考了以下 MIT 许可的社区项目；初始词典种子来自其 1.8.0 / 1.6.0 词典包，完整版权与许可文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)：

- [Shimizu233/copilot-zh](https://github.com/Shimizu233/copilot-zh)（MIT，0.4.5 / 上游 1.8.0，commit `da0241ce5625baa9187411033a78c65a8324e504`）——运行时注入架构、词典 schema 与 1.8.0 词典主种子、启动器与安装器参考；
- [a19353433291/copilot-zh](https://github.com/a19353433291/copilot-zh)（MIT，0.10.2 / 字典包 1.6.0，commit `51debdd3f885987a4c0cfb32577ee5c753409174`）——从 `github.exe` 内嵌 brotli JS chunk 提取 UI 文案的思路与启发式过滤、品牌保留名单与 1.6.0 词典补充种子；
- [chengran123456/GitHub-ZH-CN-Patch](https://github.com/chengran123456/GitHub-ZH-CN-Patch)（MIT，commit `f5eab7688dc39acfce5bfb584e57bdc2f90f31c2`）——轻量 CDP 注入与词典结构参考。

上游官方仓库（发布页、changelog 与文档，不含桌面端源码）：<https://github.com/github/app>

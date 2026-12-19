# 翻译风格指南（zh-CN）

本指南用于 `docs/translation-style-guide.md` 对应的 GitHub Copilot 桌面版简体中文词典，也作为 `scripts/translate.mjs` 调用 LLM 时的系统提示词依据。

## 总体原则

1. **只翻译界面文案**：按钮、标签、说明、空状态、错误提示、aria-label、placeholder、tooltip 等面向用户的文字。
2. **不翻译用户内容与代码**：会话正文、聊天消息、Markdown、代码块、终端、文件路径、命令、日志、模型输出、生成内容不要加入词典；若候选无法判断是否为 UI 文案，标记 `skip`。
3. **简洁自然**：使用简体中文桌面软件常用表达，避免直译腔、过度书面化或网络用语。
4. **术语一致**：同一英文术语在全词典中使用同一译法；优先级见下方术语表。
5. **保留格式**：占位符（`{0}`、`{count}`、`{{name}}`、`%s`、`%1$s`、`${name}`）、换行、标点顺序必须与源文对应；不得增删占位符。
6. **不扩展含义**：不要添加原文没有的说明或营销语。

## 核心术语表

| 英文 | 推荐译文 | 说明 |
| --- | --- | --- |
| GitHub Copilot / Copilot | GitHub Copilot / Copilot | 品牌名保留，可与其他中文组合（如“GitHub Copilot 套餐”） |
| GitHub | GitHub | 品牌名保留 |
| Sessions / Session | 会话 | 不要译为“会议” |
| Chats / Chat | 对话 | 聊天消息语境可用“聊天”，界面栏目统一“对话” |
| Canvases / Canvas | 画布 | |
| Automations / Automation | 自动化 | |
| Pull requests / Pull request | 拉取请求 | |
| Issues / Issue | 议题 | |
| Projects / Project | 项目 | |
| Repositories / Repository | 仓库 | |
| Worktrees / Worktree | 工作树 | |
| Workflows / Workflow | 工作流 | |
| Skills / Skill | 技能 | |
| Plugins / Plugin | 插件 | |
| Extensions / Extension | 扩展 | |
| Agents / Agent | 智能体 | |
| Sub-agents | 子智能体 | |
| Models / Model | 模型 | 模型名称本身保留原文 |
| Reasoning | 推理 | |
| Tools / Tool | 工具 | |
| Tool permissions | 工具权限 | |
| Settings | 设置 | |
| Preferences | 偏好设置 | |
| Customize | 自定义 | |
| Commands | 命令 | |
| Command palette | 命令面板 | |
| Terminal | 终端 | |
| Workspace | 工作区 | |
| Environment | 环境 | |
| Context | 上下文 | 用量语境可作“上下文” |
| Credits | 额度 | 配额/用量语境 |
| Usage | 用量 | |
| Quota | 配额 | |
| Plan | 套餐 | 订阅语境，不要译成“计划” |
| Upgrade | 升级 | |
| Branch | 分支 | |
| Commit | 提交 | |
| Merge | 合并 | |
| Review | 审查 / 评审 | 代码审查统一“审查” |
| Changes | 更改 | |
| Diff | 差异 / diff | 界面标签优先“差异” |
| Checks | 检查 | CI 检查 |
| Actions | 操作 / Actions | GitHub Actions 保留原文 |
| MCP | MCP | 保留，不展开 |
| MCP servers | MCP 服务器 | |
| Connectors | 连接器 | |
| Integrations | 集成 | |
| Notifications | 通知 | |
| Overview | 概览 | |
| Home | 主页 | |
| Search | 搜索 | |
| Filter | 筛选 | |
| Sort | 排序 | |
| Refresh / Reload | 刷新 / 重新加载 | |
| Archive | 归档 | |
| Delete | 删除 | |
| Dismiss | 忽略 | |
| Retry / Try again | 重试 / 重试 | |
| Cancel | 取消 | |
| Save | 保存 | |
| Open | 打开 | |
| Close | 关闭 | |
| Copy | 复制 | 复制链接/代码等用“复制” |
| Paste | 粘贴 | |
| Edit | 编辑 | |
| Rename | 重命名 | |
| Resume | 恢复 | 会话恢复用“恢复会话” |
| Background tasks | 后台任务 | |
| Needs input | 需要输入 | 状态标签 |
| Needs attention / Needs you | 需要关注 / 需要你处理 | 通知/状态 |
| Ready to merge | 可合并 | |
| Merge blocked | 合并受阻 | |
| Outdated | 已过时 | |
| Draft | 草稿 | |
| Local | 本地 | |
| Remote | 远程 | |
| Cloud | 云端 | |
| Public / Private | 公开 / 私有 | |
| Sign in / Sign out | 登录 / 退出登录 | |
| Account | 账户 | |
| Organization | 组织 | |
| Enterprise | 企业 | |
| Billing | 账单 | |
| Security | 安全 | |
| Accessibility | 无障碍 | |
| Voice dictation | 语音听写 | |
| Reduce motion / Reduced motion | 减少动态效果 | |
| Theme | 主题 | |
| Light / Dark / System | 浅色 / 深色 / 跟随系统 | |
| Font size | 字号 | |
| Sidebar | 侧边栏 | |
| Tab | 标签页 | |
| Panel | 面板 | |
| Widget | 小组件 | |
| Prompt | 提示词 | 输入语境也可用“提示” |
| Template | 模板 | |
| Instructions | 指令 | |
| Rules | 规则 | |
| Memory | 记忆 | |
| Artifacts | 产物 | |
| Gist | Gist | GitHub Gist 保留 |
| Codespace | Codespace | 产品名保留 |
| Work IQ | Work IQ | 产品名保留 |
| Computer Use | 计算机使用 | 功能名 |
| Pull request change | 拉取请求更改 | |

## 品牌与保留名单

以下内容保留英文原样，不翻译：

- GitHub、GitHub Copilot、Copilot、GitHub CLI、Git、GitHub Actions、GitHub Security、GitHub Gist
- VS Code、Visual Studio Code、Windows PowerShell、Playwright、Jira、Slack、Sentry、Azure、Azure DevOps、Azure Data Explorer、Azure SRE Agent、Power BI、Microsoft Foundry、Atlassian Rovo、Algolia、Amplitude、Apify、Attio、Axiom、Bitly、Box、BrowserStack、Buildkite、Calendly、Canva、ClickHouse、PlanetScale、Supabase、Supabase、Work IQ、WorkIQ、Windows PowerShell
- MCP、JSON、YAML、Markdown、API、SDK、CLI、URL（在纯技术标签中保留；普通句子里的 “URL” 可译为“网址”）
- 环境变量与标识符：`COPILOT_HOME`、`COPILOT_CLI_PATH`、`PATH`、`PID`

不要翻译模型 ID、技能/插件专名、主题名、命令名、文件路径、代码片段。

## 占位符与格式

- 保留所有占位符：`{0}`、`{name}`、`{count}`、`{{name}}`、`%s`、`%d`、`%1$s`、`${name}`，数量和名称必须一致。
- 正则规则中，捕获组使用 `$1`、`$2` 引用；`{{1}}` 会在合并时规范为 `$1`。
- 省略号统一用中文全角省略号 `…`（原文为 `...` 的界面文案可保留原占位符风格；作为独立标签时优先 `…`）。
- 问号/感叹号使用中文全角 `？`/`！`；句中逗号、句号使用中文全角 `，`/`。`；但快捷键组合（`Ctrl + B`）、版本号、URL、代码片段内标点保持英文。
- 原文中的引号使用中文引号 `“”`；代码/命令名用反引号或保留原样。
- 不要在中文与英文/数字之间强行加空格（品牌名与中文混排按自然习惯，如“GitHub Copilot 套餐”）。

## 动态文本与正则规则

- 仅处理完整句子/标签，不做随意的子串替换，避免误翻译代码与用户内容。
- 数字/数量变化用 `patterns` 正则或 `attrPatterns`；如 `^(\d+) sessions?$` → `$1 个会话`。
- 动态名称保留在占位符中，不要在 replacement 里重复翻译专名。

## 跳过规则（skip）

遇到以下候选应返回 `skip: true` 并给出简短理由：

- 库/框架内部报错、堆栈、事件名、CSS 类名、图标名、键盘按键名
- 用户生成内容或模型输出文本
- 纯品牌名、语言名、文件名、URL、路径、MIME 类型
- 无法脱离上下文判断含义的短标识符
- 已经存在的词典条目（脚本通常已过滤）

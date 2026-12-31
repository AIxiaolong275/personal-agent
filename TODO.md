# Personal Agent TODO & 路线图

> 当前发布版本：**0.2.2**（2026-12-31）。原则：只把已发布并验证过的能力写进“已完成”；待办按真实使用痛点排序，尽量写清验收标准。

---

## 现在在哪

- 三个 npm 包已发布且可单包安装：`pa-memory-core`、`pa-memory-mcp`、`dsh-pa-memory`（均 `0.2.2`）。插件与 MCP 各自内置同版本内核，读写同一份 `~/.dsh/pa-memory/memory.db`。
- 已验证：DSH Desktop 0.4.1-alpha.1 上用包名 `dsh-pa-memory` 安装并启用；空目录按包名 `npm install` 通过；npm 官方源与 npmmirror 均显示 `0.2.2`；构建与 Node 原生测试 22/22 通过；MCP stdio 协议测试通过。
- **尚未真实验证**：Codex / Claude Code 等其他 Agent 的连续多日使用；DSH Web / CLI 完整安装流程；macOS / Linux。
- 已知边界：尚无出境前自动脱敏与隐私分级；长周期记忆合并质量待实测；管理面板仅中文。

---

## 已完成（0.2.2）

### `pa-memory-core` 内核

- SQLite WAL + 中文 bigram/trigram FTS5；可选 OpenAI 兼容 Embedding 混合检索
- 三层记忆：原始对话 `raw_turns`、记忆单元 / Bio / 种子 / 墓碑、活态档案 `dossiers`
- 稳定前缀热上下文（核心画像、协作规则、Bio、档案目录、21 天原话窗口）
- 本地检索 4 工具（`memory_search` 防自回声、`memory_open`、`memory_read_turns` 硬截断、`memory_bio`）
- 0-LLM 噪音闸门、`U@` / `A@` 防串味护栏、超长单轮不截断分段、幂等 Dreaming
- 永久防复活墓碑、Markdown 白盒镜像，以及 ChatGPT / DeepSeek / Markdown 导入器

### `dsh-pa-memory` DSH 插件

- 严格 Cordis Proxy 接入；同步注册纯 JSON Schema 工具；热上下文 `interpolate: false`
- 6 标签页零构建管理面板（总览与费用 / 活态档案 / 记忆明细 / 检索测试 / 会话与遗忘 / 设置）
- 凭据库读写（API Key 写入 `~/.dsh/.credentials.yaml` 的 `refs:`，不落入 `ui-prefs.json`）
- 只读联动 `dsh-cost-meter`；未安装时回退内置多厂商参考价

### `pa-memory-mcp` 跨工具 MCP 服务

- 零新增运行时依赖；stdio JSON-RPC 2.0（兼容 newline-delimited JSON 与 `Content-Length`）
- 7 个 MCP 工具 + `pa-memory://hot-context`、`pa-memory://dossier/<slug>` Resources
- 自动读取 `<storageDir>/ui-prefs.json` 与凭据库，复用 Embedding 配置

### 分发、文档与接入

- 三个独立 npm 包（`0.2.2`）；`dsh-pa-memory` 与 `pa-memory-mcp` 通过 `bundledDependencies` 各自内置同版本内核
- `skills/pa-memory` Skill 与 Codex / Claude Code 配置示例
- 中英文 README、插件 README、内核与 MCP 包 README、`docs/cross-tool-setup.md`、架构与记忆引擎文档已与 0.2.2 同步

---

## P0 — 接下来优先做

### 1. 隐私三层方案（最高优先）

- [ ] **出境前本地脱敏**：0-LLM 正则 + 用户自定义词表，覆盖身份证 / 手机号 / 邮箱 / 银行卡 / `sk-...` 等；在 Dreaming 与 Embedding 请求发出前生效，不向日志写明文。
  - 验收：内置样例与误杀样例测试通过；抓取一次 Dreaming 请求体，敏感字段已打码。
- [ ] **三档隐私分级**：`正常`（可整理、可跨对话）/ `仅本地`（绝不进入云端 Dreaming）/ `无痕`（不入库）；DSH 插件与 MCP 行为一致。
  - 验收：切到 `无痕` 后不产生新 `raw_turns`；`仅本地` 会话不出现在 Dreaming 请求中；有自动化测试。
- [ ] **旧库扫描与清洗**：扫描 `memory.db` 与镜像中的敏感信息，给出清单，并支持一键脱敏清洗与导出脱敏档案。
  - 验收：在旧库副本上执行清洗后，命中数归零，FTS 与档案仍可用。

### 2. 真实长周期验证与记忆质量

- [ ] 在 DSH + 至少一个其他 Agent（MCP）中连续使用 **1–2 周**，记录误召回、漏召回、串味、噪音漏网与档案合并冲突案例。
- [ ] 建立固定的“问题 → 期望证据 / 答案”小型评测集（覆盖项目决定、数字口径、过期计划、纠正），每次改检索或提炼后跑回归。
  - 验收：保留基线数字（如 Recall@k、错误率）与回归记录，而不是只看“感觉变好”。
- [ ] 在同一评测集上对比纯中文 FTS5 与硅基流动免费版 `BAAI/bge-m3` 的同义改写召回（不要误选收费的 `Pro/BAAI/bge-m3`）。
  - 验收：给出召回率、延迟与成本对比，并据此决定是否在默认引导中推荐 Embedding。

### 3. 提炼与检索精度

- [ ] 补强 `dossier.metricLocks`（硬口径锁）结构化抽取与超长助手汇总轮次的事实切分。
- [ ] 降低 `A@`（助手输出）混入用户事实的比例；补充冲突裁决与过期计划回归用例。

### 4. 跨端验证

- [ ] 在 DSH Web / CLI 与 macOS / Linux 上验证安装、运行、升级与卸载，并把实测记录补进文档。

---

## P1 — 底座治理与日常高频体验

### 插件治理（用插件管插件）

- [ ] 盘点各插件注入 `systemPrompt` 的字符数、注册工具数量与排序位置。
- [ ] 支持按场景 Preset（闲聊 / 编码开发 / 调研文档）一键精简无关工具与提示词。
- [ ] 支持覆写 / 精简单个插件的提示词与注入顺序，控制上下文成本。
- 验收：给出前后对照数据（字符数与估算 Token），且不破坏核心工具。

### 对话 / 项目空间与定时路由

- [ ] 无文件夹「自由主线」（隐式托管 `~/.dsh/pa-home`），聊成项目后一键绑定真实目录。
- [ ] 项目身份证 `project_id`（Git 根提交 / `.pa-project.json` 锚点 / 文件系统目录 ID），目录改名或挪盘不断链。
- [ ] 长期不活跃项目自动折叠归档，并联动暂停其下的定时核查任务。
- [ ] 在 DSH 原生 `@deepseek-ai/dsh-schedule` 上做薄增强层：0-Token 预检 + 去重账本 + 办完闭环 + 项目定时分流 + 可选消息渠道推送（保留原生透明过程）。
- [ ] 基于 `subagent_fork` 的 AI 辅助自动 Fork 并发，以及上下文接近上限（约 93%）时的防失忆交接提醒与模板。

---

## P2 — 行为监工与屏幕挂件

- [ ] **行为信号 + 节点对账监工 + 三态模式锁**（不做纯正则抓偷懒词）
  - [ ] `讨论 / 执行 / 交付审查` 三态模式锁（讨论期在工具层硬拦写文件与修改命令）
  - [ ] 死循环与假完成硬校验（同错重复 ≥2 次或无进展自动强停、停止后台任务、提示音；完成前核对真实校验退出码）
  - [ ] 关键节点独立三方对账（仅输入原始需求 + 真实 diff / 产物 + 真实运行输出）
- [ ] **DSH 屏幕自由挂件（Overlay Widget）**
  - [ ] 轻量、可拖拽 / 缩放 / 关闭的悬浮层，支持倒计时、任务进度条或小工具，与 `intelligent-ui` 卡片互补

---

## 发版检查清单

- [ ] `npm run build`
- [ ] `npx tsc -p tsconfig.tests.json`
- [ ] `npm test`
- [ ] `npm run pack:release`（校验三个 tarball 确实捆入内核与 `LICENSE`）
- [ ] 文档改动：相对链接 / 锚点检查通过；无真实姓名、绝对用户路径、密钥或聊天导出
- [ ] 发布顺序：`pa-memory-core` → `pa-memory-mcp` / `dsh-pa-memory`；发布 `./release/*.tgz`，不要直接发布包目录
- [ ] 发布后 `npm view <pkg> version` 确认；npmmirror 有数分钟到十几分钟延迟，按需等待或先使用官方源

> 维护者备忘：npm 11 创建 granular access token 时，`--packages-all` 会返回 400，正确写法是 `--packages='*'`；若账号未绑定 TOTP，创建令牌会要求邮箱 OTP。

---

## 明确不做（已主动砍掉）

- ~~重型自研 Office `.mjs` 排版引擎~~（慢且重，非当前刚需）
- ~~重造独立 cron 定时调度器~~（复用 DSH 内置的 `@deepseek-ai/dsh-schedule`）
- ~~纯正则扫 `mock/skip/hardcode` 抓偷懒词监工~~（误报漏报都太高，改走客观行为信号）
- ~~云端强绑定重 VM~~（坚持本地优先、模型可替换、低成本）

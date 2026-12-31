<p align="center">
  <img src="packages/dsh-memory-plugin/assets/icon.svg" width="84" height="84" alt="Personal Agent icon">
</p>

<h1 align="center">Personal Agent</h1>

<p align="center">
  <strong>Personal Agent —— 长在 DSH 0.4+ 与 MCP 之上的模块化个人智能体升级套件</strong><br>
  当前首个发布并进入 Beta 的核心底座：跨工具长期记忆 <code>pa-memory</code> v0.2.2
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-pa-memory"><img alt="npm dsh-pa-memory" src="https://img.shields.io/npm/v/dsh-pa-memory?label=dsh-pa-memory&color=4f46e5"></a>
  <a href="https://www.npmjs.com/package/pa-memory-mcp"><img alt="npm pa-memory-mcp" src="https://img.shields.io/npm/v/pa-memory-mcp?label=pa-memory-mcp&color=7c3aed"></a>
  <a href="https://www.npmjs.com/package/pa-memory-core"><img alt="npm pa-memory-core" src="https://img.shields.io/npm/v/pa-memory-core?label=pa-memory-core&color=0f766e"></a>
  <img alt="Node.js 22.19+" src="https://img.shields.io/badge/Node.js-%E2%89%A522.19-339933">
  <img alt="DSH 0.4.0-rc.1+" src="https://img.shields.io/badge/DSH-%E2%89%A50.4.0--rc.1-4f46e5">
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-blue"></a>
</p>

<p align="center">简体中文 | <a href="README.en.md">English</a></p>

---

Personal Agent 是一套长在 **DeepSeek Harness（DSH 0.4+）与标准 MCP** 之上的模块化个人智能体升级套件，目标是把 Chat（深度思考与讨论）、Work（调研 / 文档 / 办公）、Project（跨月项目推进）、Code（编程与调试）以及主动跟进统一到一个本地优先、模型可替换、可跨年持续使用的个人 Agent 中。它不是给某一个聊天窗口加记忆的小插件，也不重造 Agent 底座。

当前**首个发布并进入 Beta 的核心底座**是跨工具长期记忆模块 **`pa-memory` v0.2.2**（`pa-memory-core` / `dsh-pa-memory` / `pa-memory-mcp`）：DSH 插件与任何支持 stdio MCP 的 Agent 共用同一份本地记忆库。云端与 ChatGPT / Google 等跨厂商连接器、让 DeepSeek 获得长思考与多方面思考的深度思考增强、富 Markdown / Office 体验，以及其余完整模块仍在规划中——完整版图见[模块版图](#personal-agent-模块版图)与 [`VISION.md`](VISION.md)，未实现的部分不会被写成已上线。

[快速开始](#快速开始) · [为什么先从记忆开始](#为什么先从记忆开始) · [功能](#功能) · [工作原理](#工作原理) · [配置](#配置) · [隐私与数据](#隐私与数据) · [常见问题](#常见问题) · [开发](#开发) · [模块版图](#personal-agent-模块版图) · [共创群](#共创群)

---

## 快速开始

> 以下安装与使用说明针对当前已发布的 P0 长期记忆模块（`pa-memory` v0.2.2）；其他模块尚未发布。全局定位见 [`VISION.md`](VISION.md)。

环境要求：**Node.js ≥ 22.19**（推荐 Node 24；使用内置 `node:sqlite`，无需 Python 或 C++ 编译工具链）与 **DSH ≥ 0.4.0-rc.1**（仅使用 MCP 时不需要 DSH）。

### 1. DSH 插件

1. 打开 DSH → 侧栏 **插件** → **添加插件** → **安装第三方插件**。
2. 在「包名或地址」中输入 `dsh-pa-memory`，点击 **安装**，按提示重启 DSH。
3. 打开 **设置 → 长期记忆**，或在对话中输入 `/memory status` 确认已加载。

插件包自带同版本的 `pa-memory-core`，不需要克隆仓库、构建或单独安装内核。

> 离线环境可先运行 `npm run pack:release`，然后在同一个输入框粘贴 `release/dsh-pa-memory-0.2.2.tgz` 的绝对路径安装。

### 2. 其他 Agent（MCP）

只需要 Node.js 和 `npx`，不用安装 DSH。只要你的 Agent 支持标准 stdio MCP，就能通过 `pa-memory-mcp` 接入，并默认读写与 DSH 相同的 `~/.dsh/pa-memory/memory.db`。

把下面这段提示词发给你的 Agent，让它自己完成配置：

```text
请帮我把 pa-memory-mcp 接入当前 Agent 的 MCP 配置：先确认 Node.js 版本 ≥ 22.19 且 npx -y pa-memory-mcp --help 能正常运行；添加名为 pa-memory 的 stdio 服务，command 为 npx，args 为 ["-y", "pa-memory-mcp", "--source", "mcp"]（Windows 无法直接启动 npx 时改用 command 为 cmd、args 为 ["/c", "npx", "-y", "pa-memory-mcp", "--source", "mcp"]）；如果当前 Agent 支持 Skills，请把仓库里的 skills/pa-memory 安装到对应目录；重载 MCP 连接后调用 memory_status 验证，并告诉我你改了哪个配置文件、是否连接成功、返回的存储路径。不要删除或修改 ~/.dsh/pa-memory 目录。
```

手动配置步骤与排障见 [`docs/cross-tool-setup.md`](docs/cross-tool-setup.md)。

### 3. 验证三端连通

- DSH：`/memory status` 查看库统计与存储路径。
- 其他 Agent：调用 `memory_status`，看到与 DSH 相同的会话数、记忆单元数与档案数。
- 在任一客户端新记录的内容，其他客户端可以立即检索；不需要导出、导入或同步服务。

---

## 为什么先从记忆开始

长期记忆是 Personal Agent 的 P0 第一块核心底座，也是目前唯一已发布、可直接安装的模块。它先解决“AI 能否跨模型、跨工具、跨时间真正记住一个人”的问题；完整全局版图见文末[模块版图](#personal-agent-模块版图)。

- **一个内核，多个客户端。** DSH 插件与 MCP 服务都基于 `pa-memory-core`：同一套存储、检索、Dreaming 与遗忘规则。会话来源不同，记忆库是同一个。
- **原话是证据，总结只是索引。** Layer 0 保存不可变原文（自动剔除 `thinking` / `reasoning` 块）；提炼出的记忆单元绑定真实 `[session:turn]` 坐标与说话人 `U@` / `A@`，不会把未确认的助手输出混成用户决定。
- **日常对话不额外调用模型。** 热上下文注入 system prompt 的稳定前缀（`order: 50`、`interpolate: false`），可命中 Prompt Cache；检索、展开档案、回读原文全部在本地完成。只有空闲后的 Dreaming 整理才调用你配置的模型。
- **白盒、可删除、可迁移。** 记忆存在你的 SQLite 里，同时导出可读的 Markdown 镜像；`forget` 在单个事务内删除派生记忆、打码原文并写入永久墓碑，重跑 Dreaming 也不会复活。
- **模型与厂商可替换。** 不依赖某一家的记忆 API；Dreaming 默认用 DSH 当前模型，也可以单独指定 Provider / Model / Endpoint；Embedding 可关、可选任意 OpenAI 兼容服务。

```mermaid
flowchart TB
    subgraph clients["你的客户端"]
        DSH["DeepSeek Harness<br/>dsh-pa-memory 插件"]
        CC["Claude Code"]
        CX["Codex CLI / 其他 MCP 客户端"]
    end
    DSH -->|"Cordis 插件 API"| CORE["pa-memory-core<br/>同一内核 · 零第三方运行时依赖"]
    CC -->|"stdio MCP · pa-memory-mcp"| CORE
    CX -->|"stdio MCP · pa-memory-mcp"| CORE
    CORE --> DB[("memory.db<br/>SQLite WAL + FTS5")]
    CORE --> MIRROR["mirror/<br/>Markdown 镜像"]
    CORE -.->|"仅 Dreaming / Embedding"| LLM["你配置的模型服务"]
```

---

## 功能

### 自动运行的记忆闭环

| 阶段 | 行为 |
|---|---|
| **采集（0 LLM）** | 监听 DSH 会话事件，只记录主会话的用户与助手正文；子 Agent 会话跳过，思考块剔除。 |
| **热上下文（0 LLM）** | 新会话自动携带核心画像、协作规则、显式 Bio、活态档案目录与近期 21 天原话窗口；`interpolate: false` 保证用户正文里的特殊字符不会破坏提示词。 |
| **按需回忆（0 LLM）** | 模型通过 `memory_search` → `memory_open` / `memory_read_turns` 本地检索，避免把整库塞进上下文；`excludeSessionId` 防止把当前会话刚说的话当成历史。 |
| **空闲整理（Dreaming）** | 一轮对话结束且空闲 5 分钟后增量运行；先通过 0-LLM 噪音闸门（寒暄、纯安装/报错刷屏直接跳过），再调用模型提炼记忆单元、合并活态档案。 |
| **遗忘** | 用户明确要求「忘掉 XX」时写入永久墓碑，级联删除单元/Bio/种子、脱敏打码原文并更新索引。 |

### DSH 管理面板：设置 → 长期记忆

| 标签页 | 能做什么 |
|---|---|
| **总览与费用** | 会话 / 原文 / 记忆单元 / 档案 / 噪音拦截数、最近 Dreaming 时间，以及记忆模块独立 Token 与费用/额度估算（只读联动 `dsh-cost-meter`，未安装时回退内置参考价）。 |
| **活态档案** | 查看每份档案的当前定稿、硬口径锁、演进时间线与已知空白。 |
| **记忆明细** | 按标签（事实 / 纠偏 / 约束 / 偏好 / 计划 / 助手输出）与关键词筛选，展开对应原文证据。 |
| **检索测试** | 不经模型、0 Token 测试任意查询的召回结果与排序。 |
| **会话 / 遗忘** | 查看会话提炼与噪音拦截状态，管理显式 Bio、查看墓碑或手动永久遗忘。 |
| **设置** | 开关自动 Dreaming、调整空闲阈值与窗口参数、切换费用口径、配置 Embedding / 独立整理模型并测试连通。 |

### 斜杠命令（DSH）

| 命令 | 作用 |
|---|---|
| `/memory status` | 存储路径、库统计、Embedding 状态、累计调用与独立费用/额度估算 |
| `/memory search <关键词或问题>` | 零模型费本地检索 |
| `/memory open <slug>` | 展开指定活态档案 |
| `/memory dream [--force]` | 手动触发一次后台整理（`--force` 强制重新合并） |
| `/memory forget <关键词>` | 永久遗忘并写入防复活墓碑 |
| `/memory refresh` | 重新导出 Markdown 镜像并清空热上下文缓存 |

### 工具清单

**DSH 插件内注册（4 个，由 DSH 模型按需调用）**：

| 工具 | 作用 |
|---|---|
| `memory_search` | 混合检索历史记忆，带归因标签、时间、`[session:turn]` 坐标与档案 1 跳关联 |
| `memory_open` | 展开活态专题档案（支持 `all / current / metrics / timeline / gaps` 分段） |
| `memory_read_turns` | 按精确会话 ID 与起止轮次直读逐字原文（单次硬上限 10 轮 / 3200 字） |
| `memory_bio` | 显式 `save / update / forget`，仅在用户明确要求时调用 |

**MCP 服务暴露（7 个，供其他 Agent 调用）**：

| 工具 | 作用 |
|---|---|
| `memory_context` | 获取热上下文基线（画像、协作规则、Bio、档案目录、匹配工作区档案与近期原话） |
| `memory_search` | 混合检索，支持 `exclude_session_id` |
| `memory_open` | 展开活态专题档案 |
| `memory_read_turns` | 直读逐字原文，自动返回 `next_start_turn` 分页 |
| `memory_bio` | 显式 `save / update / forget` |
| `memory_record` | 将关键结论追加写入 Layer 0，供后续 Dreaming 整理（不直接写记忆单元） |
| `memory_status` | 库规模、Embedding 状态与累计调用统计 |

Resources：`pa-memory://hot-context`、`pa-memory://dossier/<slug>`。

---

## 工作原理

### 三层记忆

| 层级 | 内容 | 说明 |
|---|---|---|
| **Layer 0 · 原始经历** | `raw_turns` | 不可变对话底稿，记录 `session_id`、`turn_idx`、`U@`/`A@`、时间戳；`forget` 会对其打码并标记 `redacted`。 |
| **Layer 1 · 记忆单元** | `memory_units`、`bio_items`、`seed_pool`、`tombstones` | 带标签、说话人、认知状态、有效时间、可选向量与证据坐标的原子记忆；显式 Bio、待沉淀种子与永久墓碑。 |
| **Layer 2 · 活态档案** | `dossiers`、`dossier_links` | 围绕持续演进的项目/主题维护当前定稿、`metric_locks`、时间线、已知空白、触发词与关联。 |

数据库默认位于 `~/.dsh/pa-memory/memory.db`（开启 `WAL`、`foreign_keys = ON`、`busy_timeout = 5000`），Markdown 镜像输出到 `~/.dsh/pa-memory/mirror/`。详细表结构与字段见 [`docs/memory.md`](docs/memory.md)。

### 一次对话发生了什么

```text
对话轮次 ──(0 LLM)──▶ raw_turns ──(空闲 5 分钟 / 手动)──▶ 噪音闸门 ──▶ Dreaming
                                                               │
                                                               ├▶ memory_units（绑定 [session:turn]、U@/A@）
                                                               ├▶ dossiers（当前定稿 / 硬口径锁 / 时间线 / 空白）
                                                               └▶ mirror/*.md（白盒镜像）
新会话 ──▶ 稳定前缀热上下文（0 额外模型调用）
          └─ 需要细节时：memory_search → memory_open / memory_read_turns
```

- **检索**：中文 bigram/trigram FTS5 全文索引 + 可选 Embedding 余弦相似度融合；命中单元后关联所属活态档案，原文片段只作为兜底。
- **Dreaming 护栏**：超长单轮按有界片段分段，不静默丢尾；强制校验证据与说话人，过期未验证的计划标记 `[EXPIRED_PLAN]`；`content_hash` 保证增量幂等。
- **并发**：DSH 与多个 MCP 进程共享同一份 WAL 数据库，写入走短事务，不做长时持锁。
- **凭据**：在设置页填写的 API Key 写入 `~/.dsh/.credentials.yaml` 的 `refs:`，`ui-prefs.json` 不落明文，页面仅回显脱敏摘要。

更多实现细节见 [`docs/architecture.md`](docs/architecture.md)。

---

## 配置

绝大多数选项可在 **设置 → 长期记忆 → 设置** 中直接修改。保存后写入 `<storageDir>/ui-prefs.json` 并热生效（Embedding、Dreaming 开关、空闲阈值、费用口径等），无需重启。

如果需要在 profile 的 `cordis.patch.yml` 中声明静态默认值，常用字段如下：

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `enabled` | boolean | `true` | 启用 / 停用插件 |
| `storageDir` | string | `~/.dsh/pa-memory` | 记忆库目录（留空跟随 `DSH_HOME`） |
| `autoDreamEnabled` | boolean | `true` | 停聊后自动后台整理 |
| `autoDreamIdleMs` | number | `300000` | 空闲触发阈值（毫秒，默认 5 分钟） |
| `dreamingProvider` | string | `""` | 后台整理模型 Provider（留空跟随宿主默认） |
| `dreamingModel` | string | `""` | 后台整理模型 ID（留空跟随宿主默认） |
| `dreamingBaseUrl` | string | `""` | 独立整理模型的 OpenAI 兼容 Endpoint（可选） |
| `dreamingApiKeyEnv` | string | `""` | 独立整理模型密钥在凭据库/环境变量中的名字（可选） |
| `billingMode` | string | `auto` | 费用展示：`auto`（联动 `dsh-cost-meter`）/ `official_cny` / `plan_quota` |
| `priceTier` | string | `auto` | 官方定价时段：`auto` / `off_peak` / `peak` |
| `recentWindowDays` | number | `21` | 热上下文近期原话窗口天数 |
| `coreProfileMaxChars` | number | `5500` | 长期综合画像字符上限 |

```yaml
- id: dsh-pa-memory
  name: dsh-pa-memory
  config:
    enabled: true
    autoDreamEnabled: true
    billingMode: auto
```

**Embedding（可选，默认关闭）**：默认中文 FTS5 即可使用。需要“换一种说法也能搜到”时，在设置页选择硅基流动免费预设 `BAAI/bge-m3`（注意不要误选收费的 Pro 版本），或填写任意 OpenAI 兼容 Embeddings 接口并保存 API Key；点击测试连通后热生效。MCP 服务会复用同一份 `ui-prefs.json` 与凭据库。环境变量 `PA_MEMORY_EMBEDDING_BASE_URL`、`PA_MEMORY_EMBEDDING_MODEL`、`PA_MEMORY_EMBEDDING_API_KEY_ENV`、`PA_MEMORY_EMBEDDING_DIMENSIONS` 可覆盖。

**MCP 的自定义路径**：`--storage-dir <path>` 优先于环境变量 `PA_MEMORY_DIR`；都没有时默认 `~/.dsh/pa-memory`。DSH 插件端对应 `storageDir` 配置。三端要共享同一份记忆时，请确保指向同一个目录。

---

## 隐私与数据

**默认保存位置**（均在本机）：

- `~/.dsh/pa-memory/memory.db`：SQLite 主库（原始对话、记忆单元、档案、Bio、墓碑、用量统计）
- `~/.dsh/pa-memory/mirror/`：可读 Markdown 镜像
- `~/.dsh/pa-memory/ui-prefs.json`：界面偏好（不含 API Key 明文）
- `~/.dsh/.credentials.yaml` 的 `refs:`：你在设置页保存的 API Key（由 DSH 凭据库管理）

**哪些数据会离开本机**（说清楚，不藏）：

1. **Dreaming 整理**：空闲后会把待整理的会话内容发送给你配置的模型（默认跟随 DSH 当前模型，也可单独指定 `dreamingProvider / dreamingModel / dreamingBaseUrl`）。
2. **Embedding**：开启向量检索后，新增/查询的文本会发送给你配置的 Embedding 服务；关闭时只走本地 FTS5。
3. **工具结果**：Claude Code / Codex 等客户端调用 MCP 后，返回的记忆片段会作为工具结果交给该客户端自己的模型，受该客户端的数据策略约束。

当前版本**尚未实现**出境前自动脱敏与 `正常 / 仅本地 / 无痕` 三档隐私分级（P0 规划）。在补齐之前，不要把 API Key、身份证号、银行卡号等敏感信息粘贴进对话。已实现的是本地存储、凭据库隔离与永久遗忘墓碑：**卸载插件不会删除记忆库**，要彻底清空请手动删除 `~/.dsh/pa-memory/`；或在 DSH 中使用 `/memory forget <关键词>` / 面板中的「会话 / 遗忘」逐个遗忘。

备份与迁移：直接复制整个 `~/.dsh/pa-memory/`，并在各客户端配置中指向新目录即可。

---

## 兼容性与已知限制

| 组件 | 版本 | 环境要求 |
|---|---|---|
| `dsh-pa-memory` | 0.2.2 | DSH `>=0.4.0-rc.1 <0.5.0-0`、Node.js `>=22.19.0` |
| `pa-memory-mcp` | 0.2.2 | Node.js `>=22.19.0`；stdin/stdout JSON-RPC 2.0（newline-delimited JSON 与 `Content-Length`），协议版本 `2025-03-26` / `2024-11-05` |
| `pa-memory-core` | 0.2.2 | Node.js `>=22.19.0`；零第三方运行时依赖 |

当前版本已在 **Windows、Node.js 24.19.0、DSH Desktop 0.4.1-alpha.1** 上完成构建、打包、独立安装验证与测试；macOS / Linux、DSH Web / CLI 尚未逐一实测。

**已知限制（不冒充已完成）：**

- 隐私自动脱敏、出境前本地正则/词表脱敏、三档隐私分级与旧库清洗仍在 P0 路线图中。
- 长周期增量质量仍在实测：连续几十个新会话后的档案合并、新旧冲突裁决需要更多真实样本；当前评估来自历史数据导入与短期使用。
- 纯 FTS5 对完全不同的同义说法召回有限；接入免费 Embedding 后能否稳定改善，尚未完成正式对比评测。
- 管理面板当前仅中文界面。
- 费用与额度都是基于 `dsh-cost-meter` 或内置官方参考价的**估算**，实际以厂商账单为准。

---

## 常见问题

**装完重启 DSH 后，设置里没看到「长期记忆」？**

确认 Node.js 与 DSH 版本满足上表要求，且插件页中 `dsh-pa-memory` 已安装并启用；彻底退出并重启 DSH。若通过 `npm run pack:release` 的本地包安装，请确认填的是 `release/dsh-pa-memory-0.2.2.tgz` 的绝对路径。

**之前是用本地目录 link 安装的，怎么切到 npm 版本？**

在 DSH 插件页卸载现有 `dsh-pa-memory`，再用「添加插件 → 安装第三方插件」输入 `dsh-pa-memory` 安装并重启。记忆数据保存在 `~/.dsh/pa-memory/`，不在插件目录里，不会丢失。

**刚聊完几句，为什么 `/memory status` 显示还没提炼？**

自动 Dreaming 默认在停聊 5 分钟后触发；极短寒暄、纯排错刷屏会被 0-LLM 噪音闸门直接跳过。想立刻验证可执行 `/memory dream`。

**配置 Embedding 时选哪个模型？**

在设置页使用免费预设 `BAAI/bge-m3`，不要误选收费的 `Pro/BAAI/bge-m3`；也可以使用任何 OpenAI 兼容的 Embeddings 接口。

**为什么模型不总是主动查记忆？**

记忆工具是“按需调用”的，不强制每轮触发。涉及过往经历、项目决定、数字口径时由模型调用 `memory_search` / `memory_open` / `memory_read_turns`；当前会话上下文足够或纯通用问答时不会调用。可在系统提示与工具描述中看到触发规则。

**卸载会删记忆吗？**

不会。卸载插件或移除 MCP 配置都不会删除 `~/.dsh/pa-memory/`；卸载也会保留你的数据，便于以后重新安装继续使用。

**数据会离开本机吗？**

见[隐私与数据](#隐私与数据)。默认本地存储；Dreaming 与 Embedding 会把相应内容发给您配置的模型服务，工具结果会进入客户端模型的上下文。

---

## 开发

```bash
npm install
npm run build                  # 构建内核、插件与 MCP
npx tsc -p tsconfig.tests.json # 编译测试
npm test                       # 运行测试
npm run pack:release           # 生成 release/ 下三个可独立安装的 .tgz
```

| 包 | npm 名称 | 职责 |
|---|---|---|
| [`packages/memory-core`](packages/memory-core) | `pa-memory-core` | 唯一内核：SQLite + WAL、中文 FTS5、可选向量、热上下文、Dreaming、墓碑、Markdown 镜像、导入器 |
| [`packages/dsh-memory-plugin`](packages/dsh-memory-plugin) | `dsh-pa-memory` | DSH 0.4+ 原生插件：热上下文注入、4 个工具、`/memory` 命令、6 标签页 UI、凭据与费用联动 |
| [`packages/memory-mcp`](packages/memory-mcp) | `pa-memory-mcp` | 标准 stdio MCP 服务：7 个工具 + Resources，自动复用 DSH 的 Embedding / 凭据配置 |
| [`skills/pa-memory`](skills/pa-memory) | — | Codex / Claude Code 的记忆调用纪律 Skill 与配置模板 |

**关于“单包安装”**：`dsh-pa-memory` 与 `pa-memory-mcp` 的发布包通过 `bundledDependencies` 各自内置相同版本的 `pa-memory-core`，因此每个包都能在空目录单独安装，不依赖 monorepo 或本地 `file:` 依赖；同时 `pa-memory-core` 也可单独发布供其他项目直接使用。修改内核版本后请同时更新三个包的版本号并重新 `npm run pack:release`。

`pack:release` 会校验每个 tarball 确实包含捆入的内核与 `LICENSE`。发布时请直接 `npm publish` 这三个 tarball（不要发布包目录，否则 `bundledDependencies` 不会被打进去），顺序为 `pa-memory-core` → `pa-memory-mcp` / `dsh-pa-memory`。贡献流程见 [`CONTRIBUTING.md`](CONTRIBUTING.md)，仓库约束见 [`AGENTS.md`](AGENTS.md)。

---

## Personal Agent 模块版图

长期记忆是 Personal Agent 的 P0 第一块底座，不是全部。完整蓝图、硬性红线与评测方式见 [`VISION.md`](VISION.md)，可执行清单见 [`TODO.md`](TODO.md)：

| 优先级 / 状态 | 模块 | 现在与目标 |
|---|---|---|
| **已发布 v0.2.2（Beta）** | **统一长期记忆** `pa-memory` | 本地 SQLite、Layer 0 原话证据、热上下文、按需检索、Dreaming、墓碑、DSH 插件 + MCP 跨工具共享。归因防污染、多粒度回溯、口径锁等更深能力仍在持续建设。 |
| **P0（最高优先；部分规划）** | **记忆隐私主权** | 出境前本地脱敏、本地假名 / 代号双向替换网关（按平台独立开关）、`正常 / 仅本地 / 无痕` 三档隐私分级、旧库扫描清洗；属于统一长期记忆的 P0 硬要求。 |
| **P1（规划）** | **深度思考增强** | 不改模型权重，通过 DSH 思考插件与 Agent 编排，在复杂问题上做多角度拆解、反方质疑、证据 / 工具校验与独立复核；按需触发并控制总成本。 |
| **P1（规划）** | **通用性格与弱模型行为矫正 + 程序级异常监工** | 可配置的通用行为框架：治风险厌恶、越权多虑、盲目笃定 / 假完成 / 滑头免责、被质疑摇摆、死循环空转；含三态模式锁、超时 / 退出码校验、熔断与人工接管。 |
| **P1（规划）** | **多插件冲突调度治理** | 盘点提示词 / 工具 / 排序；按场景动态裁剪工具子集与提示词；区分无感后台中间件与显式工具；建立优先级与互斥仲裁，并推动宿主底层能力进入 DSH 上游。 |
| **P1（后续讨论补充）** | **自由主线 + 项目空间 + 并发对话治理** | 不绑文件夹的自由主线；路径无关的 `project_id`；项目归档与联动暂停；`subagent_fork` 并发；约 93% 上下文防失忆交接；文档终稿 / 过程 / 历史分离。 |
| **P2（规划）** | **主动性与后台常驻任务** | 在 DSH 原生 `dsh-schedule` 上做 0-Token 条件预检、去重账本与办完闭环；区分随口一提 / 确认跟踪、研究中和已授权执行；支持离线持久化与恢复；主动操作遵守授权边界；全程透明。 |
| **P2（规划）** | **跨平台连接器 + 多 Agent 协同** | 多设备云同步 / 备份；面向 ChatGPT Work、Gemini Task 等网页端 AI 的连接器，实现跨厂商双向共享同一份记忆、无需手动搬运；DSH 作为中枢调度外部 Agent，加目标、轮数、预算、结构化回报、隔离目录与审批边界。 |
| **P2（规划）** | **Intelligent UI + AI 原生办公 + 交互表面** | 按需型交互界面（受调度与成本门控）；富 Markdown + 渲染器 / 编辑器、Office 导出与查看器；可拖拽悬浮挂件；以真实端到端体验验收。 |

> 除第一行 `pa-memory` v0.2.2 外，其余模块均为规划或设计方向，尚未发布，不代表现已可用。

---

## 共创群

欢迎加入 Personal Agent 共创群，反馈使用问题、记忆召回反例，或一起讨论下一步方向。

![Personal Agent 共创群二维码](assets/community-qr-2027-01-07.png)

> 该二维码 7 天内（2027-01-07 前）有效；过期后请提 [Issue](https://github.com/AIxiaolong275/personal-agent/issues) 获取最新入群入口。

---

## 许可证

[Apache-2.0](LICENSE)。

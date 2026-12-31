# Personal Agent

[English](README.en.md) | 简体中文

> 本地优先、跨工具共享、记忆可审计的个人 Agent 模块套件（基于 **DSH 0.4+**，通过标准 MCP 兼容 **Codex / Claude Code**）。

**当前状态：核心记忆模块与跨工具接入已进入 Beta 实测期；其余模块仍处规划阶段。**

我们严格区分「已经跑通的代码」「正在实测的 Beta」和「还没做的设想」，**不把设计写成已完成**。

---

## 现在真实能跑什么

| 模块 | 位置 | 状态 | 实际能力 |
|---|---|---|---|
| **记忆核心** | [`packages/memory-core`](packages/memory-core) | ✅ Beta 实测 | 零运行时依赖（Node `node:sqlite` + WAL + 中文 FTS5）、可选 Embedding 混合检索、前缀缓存热上下文、0-LLM 噪音闸门 + 防串味守门离线 Dreaming、永久防复活墓碑、Markdown 白盒镜像、ChatGPT / DeepSeek / Markdown 导出导入 |
| **DSH 记忆插件** | [`packages/dsh-memory-plugin`](packages/dsh-memory-plugin) (`dsh-pa-memory` **v0.2.1**) | ✅ Beta 实测（DSH `0.4.1-alpha.1`） | 零额外费用热上下文注入、4 个按需工具、6 标签页零构建 Web 管理界面、DSH 凭据库安全填 Key、只读联动 `dsh-cost-meter`（多厂商官方价 & 套餐额度自动适配）、`/memory` 斜杠命令 |
| **跨工具 MCP 服务** | [`packages/memory-mcp`](packages/memory-mcp) (`@pa/memory-mcp` **v0.2.1**) | ✅ 新建待实测 | 零依赖标准 stdio MCP Server（兼容 newline-delimited JSON 与 `Content-Length`），直接共享同一份 `~/.dsh/pa-memory/memory.db`，暴露 7 个工具与档案 Resources |
| **通用 Skill 与模板** | [`skills/pa-memory`](skills/pa-memory) | ✅ 新建待实测 | 面向 Codex / Claude Code 的统一记忆调用纪律 `SKILL.md` 及即抄即用的 `.toml` / `.json` 配置模板 |

### 还没做、不冒充已完成的部分

- **隐私自动脱敏与分级**：目前已有永久墓碑 `forget`（删除 + 原文打码防复活），但**出境前正则/自定义词表自动脱敏**和 `正常 / 仅本地 / 无痕` 三档隐私分级尚未开发（P0）。
- **插件治理、对话/项目空间与定时路由、行为监工、屏幕自由挂件**：均处于规划清单中，见 [`TODO.md`](TODO.md)。

---

## 整体架构

```text
DSH Desktop (dsh-pa-memory)    Codex CLI / Claude Code / 其他 MCP 客户端
         │                                     │
         │ Cordis 插件 + Web UI                │ stdio MCP (@pa/memory-mcp) + pa-memory Skill
         └──────────────────┬──────────────────┘
                            ▼
                @pa/memory-core (零运行时依赖)
   ┌────────────────────────┼────────────────────────┐
   │                        │                        │
前缀缓存热上下文       混合检索（FTS5+可选向量）   守门离线 Dreaming
(0 LLM 费)           (4 工具+防回声+硬截断)      (0-LLM 噪音闸门)
   │                        │                        │
   └────────────────────────┼────────────────────────┘
                            ▼
        ~/.dsh/pa-memory/memory.db (SQLite + WAL)
        ~/.dsh/pa-memory/mirror/   (白盒 Markdown 镜像)
```

---

## 记忆模块诚实评估（Beta 已知短板）

实测中已跑通 DSH 自主检索、直读原文、跨话题判断及 5 分钟空闲 Dreaming 的 0-Token 噪音拦截，但**现阶段仍只能算可用 Beta，不能宣称彻底完成**：

1. **缺乏多周连续增量压力测试**：目前大部分数据来自历史导入，连续聊几十个新会话后，活态档案合并质量与新旧冲突裁决仍需观察。
2. **默认纯 FTS5 对纯同义换说法召回偏弱**：需接入硅基流动免费版 `BAAI/bge-m3`（在「设置 → Embedding」填入 Key 即可热启用）后做对比评测。
3. **提炼细节仍有小瑕疵**：个别档案卡的硬口径锁字段未自动填满（目前靠 `memory_units` Top 1 兜底），超长助手汇总轮次未拆成结构化单元（目前靠原文片段兜底）。
4. **“积累阅历”闭环尚未经真实长周期验证**：尚未经历多轮“判断 → 结果反馈 → 自动回溯修正经验”的真实案例。
5. **隐私自动脱敏待补**：旧导出 JSON 原文中可能包含精确个人身份信息，需等 P0 隐私三层方案上线。

---

## 快速开始

### 1. 构建与测试

环境要求：**Node.js `>= 22.19.0`**（推荐 Node 24，使用内置 `node:sqlite`，无需 C++ 编译）。

```powershell
npm install
npm run build
npx tsc -p tsconfig.tests.json
npm test
```

### 2. 接入 DSH Desktop

详见 [`packages/dsh-memory-plugin/README.md`](packages/dsh-memory-plugin/README.md)。支持通过本地目录联接挂载到 `~/.dsh/profiles/desktop`，重启后在 **「设置 → 长期记忆」** 查看总览、费用/额度统计、活态档案、记忆明细、检索测试、会话与遗忘、密钥与设置。

### 3. 接入 Codex / Claude Code / 其他 MCP 客户端

详见 [`docs/cross-tool-setup.md`](docs/cross-tool-setup.md)（包含 `codex-config.toml`、`claude-mcp.json` 与 `SKILL.md` 安装步骤）。所有客户端共用同一份 `~/.dsh/pa-memory/memory.db`（SQLite WAL 支持安全并发读写）。

---

## 设计不变量

1. 原始事件（Layer 0）与派生理解（记忆单元 / 活态档案）分离。
2. 记忆必须绑定真实 `[session:turn]` 证据与说话人（`U@` / `A@`），模型不能凭空写入事实或把未确认助手输出伪装成用户决定。
3. 当前理解变化不篡改历史；过期计划自动标记 `[EXPIRED_PLAN]`。
4. 遗忘操作写入永久墓碑并全链路删除/打码，防止重跑 Dreaming 复活。
5. 大多数噪音会话应被 0-LLM 闸门跳过，日常聊天不增加额外 LLM 调用。
6. 本地优先、模型与厂商可替换、数据白盒可导出（Markdown 镜像），**支持通过标准本地 MCP 跨工具共享同一份记忆库**。
7. 没有真实运行结果与验证证据，不得宣称完成。

---

## 明确不做（已主动砍掉的方向）

- **重型自研 Office `.mjs` 排版引擎**：让代码模型手写脚本排 Word/PPT 又慢又丑，非当前刚需。
- **重造独立 cron 定时调度器**：DSH 已内置 `@deepseek-ai/dsh-schedule`，未来只在它上面做薄包装（去重、预检、闭环）。
- **脆性正则“抓偷懒词”监工**：纯关键词容易误报漏报；后续监工改走“客观行为熔断 + 关键节点独立对账”。
- **云端强绑定重 VM**：坚持本地优先、低成本、可随时换模型换壳子。

---

## 目录一览

```text
.
├── packages/
│   ├── memory-core/          # 统一记忆核心库（SQLite + FTS5 + Dreaming + 导入器）
│   ├── dsh-memory-plugin/    # DSH 0.4+ 原生插件（v0.2.1，含 Web 管理 UI 与 Cost 联动）
│   └── memory-mcp/           # 零依赖 stdio MCP Server（@pa/memory-mcp）
├── skills/
│   └── pa-memory/            # Codex / Claude Code 通用 Skill 与配置模板
├── docs/
│   ├── architecture.md       # 早期总体架构说明
│   ├── memory.md             # 早期记忆设计笔记
│   └── cross-tool-setup.md   # 多端接入指南（DSH / Codex / Claude Code / 通用 MCP）
├── tests/                    # Node 原生测试套件
├── README.md                 # 本文件
└── TODO.md                   # 优先级路线图（含明确不做）
```

详细待办与演进顺序见 [`TODO.md`](TODO.md)。

---

## 相关文档与参与

- [`VISION.md`](VISION.md)：长期产品愿景与边界；
- [`COMPETITIVE-NOTES.md`](COMPETITIVE-NOTES.md)：借鉴对象与取舍记录；
- [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md)：仍在验证的开放问题；
- [`CONTRIBUTING.md`](CONTRIBUTING.md)：Issue、Discussion 与 PR 协作方式；
- [`COMMUNITY.md`](COMMUNITY.md)：交流群与讨论入口；
- [`AGENTS.md`](AGENTS.md)：给 AI 编码助手的仓库说明。

---

## 许可证

Apache-2.0（以仓库根目录 LICENSE 为准）。

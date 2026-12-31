# 系统架构

本文描述 **Personal Agent 当前已落地的真实架构**（基于 **DSH 0.4+** 与标准 **MCP**），以及后续模块化演进规划。不再保留早期探索阶段的 Rust 原型草稿。

---

## 1. 总体拓扑

```text
  DSH Desktop / DSH Web                  Codex CLI / Claude Code / 任意 MCP 客户端
   (dsh-pa-memory v0.2.2)                   (pa-memory-mcp v0.2.2 + Skill)
            │                                             │
            │ Cordis 插件 + 6 标签页零构建 Web UI          │ stdio JSON-RPC 2.0
            │ + 同源 /pa-memory/* HTTP 路由                │ (NDJSON / Content-Length)
            └──────────────────────┬──────────────────────┘
                                   ▼
                     pa-memory-core (零运行时依赖)
       ┌───────────────────────────┼───────────────────────────┐
       │                           │                           │
  热上下文装配                混合本地检索                 离线后台 Dreaming
  hot-context/               retrieval/                  dreaming/
  前缀缓存 · 0 额外费         FTS5 + 可选 Embedding       0-LLM 噪音闸门 + 防串味
       │                           │                           │
       └───────────────────────────┼───────────────────────────┘
                                   ▼
                ~/.dsh/pa-memory/memory.db   (SQLite WAL)
                ~/.dsh/pa-memory/mirror/     (Markdown 白盒镜像)
```

---

## 2. Monorepo 模块与依赖关系

```text
packages/memory-core   ← 唯一核心引擎（pa-memory-core，零第三方运行时依赖，Node 内置 node:sqlite）
        ▲
        ├── packages/dsh-memory-plugin   (dsh-pa-memory: DSH 0.4+ 原生插件)
        └── packages/memory-mcp          (pa-memory-mcp: 零依赖 stdio MCP Server)

skills/pa-memory       ← 跨端调用规范 SKILL.md 与 Codex / Claude 配置模板
```

发布时，`dsh-pa-memory` 与 `pa-memory-mcp` 通过 `bundledDependencies` 各自内置相同版本的 `pa-memory-core`，因此每个发布包都能单包独立安装；源码层仍然只有 `packages/memory-core` 这一个内核。

| 包 | 核心文件 | 职责 |
|---|---|---|
| `pa-memory-core` | `engine.ts`、`storage/*`、`hot-context/*`、`retrieval/*`、`dreaming/*`、`importers/*`、`tools/handlers.ts` | 三层 SQLite 存储、中文分词与 FTS5、可选向量检索、前缀缓存热上下文、0-LLM 噪音闸门、永久墓碑、Markdown 镜像与多格式导入 |
| `dsh-pa-memory` | `index.ts`、`config.ts`、`web-routes.ts`、`client.js`、`credentials-store.ts`、`cost-meter-reader.ts`、`usage-estimator.ts`、`prefs.ts`、`dsh-llm-adapter.ts` | 接入 DSH 0.4+ 运行时、注入热上下文、注册 4 个工具与 `/memory` 斜杠命令、提供零构建 6 标签页管理面板与费用/凭据集成 |
| `pa-memory-mcp` | `cli.ts`、`server.ts`、`storage-config.ts` | 将 `pa-memory-core` 暴露为标准 stdio MCP 服务（7 个工具 + 2 类 Resources），自动复用 DSH 保存的 Embedding 与凭据配置 |
| `skills/pa-memory` | `SKILL.md`、`examples/*` | 约束外部 Coding Agent 按需回忆、区分 `U@`/`A@` 发言角色、严禁未经要求乱调 `memory_bio` |

---

## 3. DSH 插件接入规范（Cordis 0.4+）

1. **严格 Proxy 注入边界**：可选服务（如 `llm`、`workingDirectory`）只在 `ctx.inject([...], scope => ...)` 回调内访问，避免触发 Cordis 严格 Proxy 报错。
2. **同步纯 JSON Schema 工具注册**：4 个工具（`memory_search`、`memory_open`、`memory_read_turns`、`memory_bio`）使用同步注册与纯 JSON Schema，避免异步未捕获异常导致宿主 fiber 退出。
3. **前缀缓存保护**：热上下文通过 `interpolate: false` 注入 `systemPrompt` 稳定前缀，保证日常对话命中模型前缀缓存且不引入额外 LLM 调用。
4. **同源 Web API + 零构建 UI**：`web-routes.ts` 在 DSH 宿主上暴露 `/pa-memory/*` 同源接口，`client.js` 直接挂载到「设置 → 长期记忆」，无需前端打包构建步骤。
5. **被动采集 Layer 0**：监听对话完成事件记录纯净的用户与助手正文，过滤冗长思考链噪音。

---

## 4. 跨端 MCP stdio 与并发设计

- **双帧协议兼容**：`server.ts` 同时支持 newline-delimited JSON 与 `Content-Length` 帧头，适配 Codex CLI、Claude Code、Cursor 等不同 MCP 客户端实现。
- **命令行参数**：支持 `--storage-dir <path>`、`--workspace <path>`、`--source codex | claude_code | mcp | manual` 与 `-h/--help`。
- **SQLite WAL 多进程并发**：打开数据库时启用 `PRAGMA journal_mode = WAL;`、`PRAGMA foreign_keys = ON;` 与 `PRAGMA busy_timeout = 5000;`，DSH 与多个 MCP 进程可安全并发读，写入走短事务。
- **只读复用 Embedding 配置**：按「环境变量 → `<storageDir>/ui-prefs.json` → `~/.dsh/.credentials.yaml` `refs:`」顺序自动解析，绝不向 stdout 或客户端输出密钥明文。

---

## 5. 凭据安全与多厂商费用联动

- **安全凭据库（`credentials-store.ts`）**：在 DSH 设置面板填入的 Embedding / 独立整理模型 API Key 直接写入 `~/.dsh/.credentials.yaml` 的 `refs:` 字段；`ui-prefs.json` 不落明文 Key，前端仅回显脱敏摘要。
- **只读联动 `dsh-cost-meter`（`cost-meter-reader.ts` + `usage-estimator.ts`）**：自动读取当前 `provider / model` 与 `dsh-cost-meter` 的币种、峰谷价表及套餐设置（适配 Qwen / 智谱 / Kimi / MiniMax / 火山 / SCNet / 百度 / 腾讯等多厂商）；未安装 `dsh-cost-meter` 时自动回退内置多厂商官方参考价。

---

## 6. 后续演进模块（规划中，尚未开发）

完整进度与取舍见 [`TODO.md`](../TODO.md)：

- **P0**：隐私三层防护（出境前本地正则/词表脱敏、`正常 / 仅本地 / 无痕` 分级、旧库清洗）、长周期真实使用调优。
- **P1**：插件治理（按场景精简提示词与工具）、与硬盘路径解耦的自由/项目空间、在 `@deepseek-ai/dsh-schedule` 上套薄增强层（0-Token 预检 + 去重账本 + 办完闭环）。
- **P2**：客观行为监工与三态模式锁（`讨论 / 执行 / 交付审查`）、DSH 页面轻量悬浮挂件（Overlay Widget）。

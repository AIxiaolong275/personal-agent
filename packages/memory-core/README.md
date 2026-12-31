# pa-memory-core

**Personal Agent 的共享记忆内核。** 一个本地优先、可审计的长期记忆引擎：SQLite + WAL、中文 FTS5、可选 Embedding、可追溯到原话的记忆单元、活态专题档案、Dreaming 与永久遗忘墓碑。

[主仓库 README](../../README.md) · [三层记忆引擎说明](../../docs/memory.md) · [系统架构](../../docs/architecture.md) · [Apache-2.0](../../LICENSE)

## 特性

- **零第三方运行时依赖**：仅使用 Node.js 内置模块与 `node:sqlite`（Node.js ≥ 22.19）。
- **三层模型**：Layer 0 不可变原话；Layer 1 记忆单元 / Bio / 种子 / 墓碑；Layer 2 活态专题档案。
- **证据可追溯**：每条提炼记忆绑定真实 `[session:turn]` 与说话人 `U@` / `A@`，不把未确认的助手输出当成用户决定。
- **双路检索**：中文 bigram/trigram FTS5 全文索引 + 可选 Embedding 余弦相似度；支持档案 1 跳关联与 `excludeSessionId` 防自回声。
- **低上下文成本**：热上下文稳定前缀（核心画像、协作规则、Bio、档案目录、近期原话窗口）；原文回读硬上限 10 轮 / 3200 字。
- **后台整理护栏**：0-LLM 噪音闸门、超长轮次不截断分段、过期计划标记 `[EXPIRED_PLAN]`、增量幂等。
- **永久遗忘**：`forget` 在单事务内写墓碑、级联删除派生记忆、打码原文并清理索引，重跑 Dreaming 不复活。
- **白盒镜像与导入器**：自动导出 Markdown 镜像，支持 ChatGPT / DeepSeek / Markdown 导出导入。

## 使用方式

通常不需要直接安装本包：

- DSH 用户安装 [`dsh-pa-memory`](../dsh-memory-plugin/README.md)；
- Claude Code / Codex / Cursor 用户配置 [`pa-memory-mcp`](../memory-mcp/README.md)。

两者都内置同版本的 `pa-memory-core`；直接依赖本包可用于把同一内核嵌入其他工具。API 入口在 `dist/index.js`，类型声明在 `dist/index.d.ts`，数据表与算法细节见 [`docs/memory.md`](../../docs/memory.md)。

## 环境要求

- Node.js `>= 22.19.0`（推荐 Node 24）。
- 使用 Node 内置 `node:sqlite`，无需 Python、C++ 或原生扩展。

## 许可证

[Apache-2.0](../../LICENSE)

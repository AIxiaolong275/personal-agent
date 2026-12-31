# 跨工具接入指南（DSH / Codex / Claude Code / 通用 MCP）

所有客户端共用**同一份本地记忆库**（默认 `~/.dsh/pa-memory/memory.db`，SQLite WAL 模式支持多进程安全并发读写）。

> 前置条件：先在仓库根目录完成构建：
>
> ```powershell
> npm install
> npm run build
> ```
>
> 构建完成后会生成 `packages/memory-mcp/dist/cli.js`（零新增运行时依赖，Node `>= 22.19.0` 即可运行）。

---

## 1. Codex CLI 接入

1. **配置 MCP Server**：打开 `~/.codex/config.toml`，参考 [`skills/pa-memory/examples/codex-config.toml`](../skills/pa-memory/examples/codex-config.toml) 添加：

```toml
[mcp_servers.pa_memory]
command = "node"
args = [
  "/path/to/personal-agent/packages/memory-mcp/dist/cli.js",
  "--source",
  "codex"
]
```

> Windows 路径建议统一使用正斜杠 `/`，如记忆库不在默认 `~/.dsh/pa-memory`，可增加环境变量 `PA_MEMORY_DIR`。

2. **安装 Skill**：将 [`skills/pa-memory`](../skills/pa-memory) 目录复制到 Codex 的 skills 目录（通常为 `~/.codex/skills/pa-memory/`），确保里面包含 `SKILL.md`。
3. **验证**：重启 Codex 会话后提问「调用 `memory_status` 查看我的长期记忆库状态」，应能看到与 DSH 完全一致的会话数、记忆单元数与档案数。

---

## 2. Claude Code 接入

1. **方式 A — 命令行一键添加（推荐）**：

```powershell
claude mcp add --transport stdio pa-memory -- node "/path/to/personal-agent/packages/memory-mcp/dist/cli.js" --source claude_code
```

2. **方式 B — 项目级 `.mcp.json`**：参考 [`skills/pa-memory/examples/claude-mcp.json`](../skills/pa-memory/examples/claude-mcp.json) 复制到项目根目录 `.mcp.json`。
3. **安装 Skill**：将 [`skills/pa-memory`](../skills/pa-memory) 目录复制到 `~/.claude/skills/pa-memory/`（或项目 `.claude/skills/pa-memory/`）。
4. **验证**：在 Claude Code 中执行 `/mcp` 确认 `pa-memory` 已连接，然后调用 `memory_status`。

---

## 3. 通用 MCP 客户端

任意支持 **stdio JSON-RPC 2.0** 的客户端（同时兼容 newline-delimited JSON 与 `Content-Length` 帧头）均可直接启动：

```text
node "<仓库路径>/packages/memory-mcp/dist/cli.js" --storage-dir "<可选自定义目录>" --source mcp
```

### 暴露的 7 个 MCP 工具

| 工具 | 作用 | LLM 成本 |
|---|---|---|
| `memory_context` | 获取热上下文基线（画像、协作规则、Bio、档案目录、近期原话） | 0 |
| `memory_search` | 混合检索（FTS5 + 可选 Embedding + 1 跳档案关联），支持 `exclude_session_id` | 0 |
| `memory_open` | 展开活态专题档案 | 0 |
| `memory_read_turns` | 按 `[session_id, start_turn..end_turn]` 直读逐字原文（硬上限 10 轮 / 3200 字） | 0 |
| `memory_bio` | 显式 `save / update / forget`（**仅用户明确要求时调用**） | 0 |
| `memory_record` | 将关键结论追加写入 Layer 0 `raw_turns`（供后续 Dreaming 统一整理） | 0 |
| `memory_status` | 查看库规模、Embedding 与累计调用统计 | 0 |

### 暴露的 Resources

- `pa-memory://hot-context` — 当前热上下文基线（Markdown）
- `pa-memory://dossier/<slug>` — 每份活态专题档案的完整 Markdown 定稿

---

## 4. Embedding 自动复用

`@pa/memory-mcp` 会自动按以下顺序只读识别 Embedding 配置（未配置时自动退回零依赖中文 FTS5）：

1. 环境变量 `PA_MEMORY_EMBEDDING_BASE_URL` / `PA_MEMORY_EMBEDDING_MODEL` / `PA_MEMORY_EMBEDDING_API_KEY_ENV`；
2. `<storageDir>/ui-prefs.json`（与你在 DSH「设置 → 长期记忆」里保存的配置自动保持一致）；
3. API Key 自动从 `~/.dsh/.credentials.yaml` `refs:` 或对应环境变量读取，**不会向 stdout 或客户端输出任何密钥**。

---

## 5. 并发安全与回滚

- **并发**：SQLite 使用 `WAL` 模式，DSH Desktop 与 Codex / Claude Code 可同时读同一份库；`memory_record`、`memory_bio` 为短事务写入。
- **卸载 / 回滚**：只需从 `~/.codex/config.toml` 或 `.mcp.json` / `claude mcp remove pa-memory` 中移除配置，并删掉复制的 `pa-memory` skill 目录即可；不会影响 `~/.dsh/pa-memory/memory.db` 里的任何数据。

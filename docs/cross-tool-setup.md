# 跨工具接入：DSH · Claude Code · Codex CLI · 其他 MCP 客户端

所有客户端都由同一个内核 **`pa-memory-core`** 驱动，默认读写同一份本地记忆库 `~/.dsh/pa-memory/memory.db`（SQLite WAL）。DSH 插件与 MCP 服务各自是独立的单包安装，不需要本地仓库路径。

> 前置条件：**Node.js ≥ 22.19**（推荐 Node 24）；只有 DSH 插件需要 **DSH ≥ 0.4.0-rc.1**。

---

## 1. DSH（插件）

### 推荐：在插件页按包名安装

1. 打开 DSH → 侧栏 **插件** → **添加插件** → **安装第三方插件**。
2. 在「包名或地址」中输入 `dsh-pa-memory`，点击 **安装**。
3. 按提示重启 DSH。
4. 打开 **设置 → 长期记忆** 或输入 `/memory status` 验证。

插件包自带相同版本的 `pa-memory-core`，无需 `npm install`、克隆仓库或构建。

### DSH Web / CLI

```bash
dsh plugin --profile web add dsh-pa-memory
```

安装后重启 `dsh web`。`desktop` profile 由桌面应用独占管理，请在桌面端插件页操作，不要用命令行管理该 profile。

### 离线 / 固定版本安装（tarball）

```bash
git clone https://github.com/AIxiaolong275/personal-agent.git
cd personal-agent && npm install && npm run build && npm run pack:release
```

然后在插件的「包名或地址」输入框中粘贴 `release/dsh-pa-memory-0.2.2.tgz` 的**绝对路径**（Windows 建议使用正斜杠 `/`），点击安装并重启。

### 从旧版本地 link 安装迁移

在插件页卸载现有的 `dsh-pa-memory`，再按前面的方式用包名（或 tarball）重新安装并重启。记忆数据位于 `~/.dsh/pa-memory/`，不在插件目录中，不会随卸载丢失。

---

## 2. Codex CLI（MCP）

在 `~/.codex/config.toml` 中添加：

```toml
[mcp_servers.pa_memory]
command = "npx"
args = ["-y", "pa-memory-mcp", "--source", "codex"]
```

**Windows 备用写法**（客户端无法直接启动 `npx` 时）：

```toml
[mcp_servers.pa_memory]
command = "cmd"
args = ["/c", "npx", "-y", "pa-memory-mcp", "--source", "codex"]
```

**安装 Skill**：将 [`skills/pa-memory`](../skills/pa-memory) 复制到 `~/.codex/skills/pa-memory/`（确保包含 `SKILL.md`）。PowerShell 示例：

```powershell
New-Item -ItemType Directory -Force $HOME\.codex\skills | Out-Null
Copy-Item -Recurse -Force skills\pa-memory $HOME\.codex\skills\pa-memory
```

重启 Codex 会话后，让 Agent 调用一次 `memory_status`。若客户端无法直接运行 `npx`，也可以 `npm install -g pa-memory-mcp`，然后把 `command` 改为 `pa-memory-mcp`（Windows 上可写完整 `.cmd` 路径）。

---

## 3. Claude Code（MCP）

命令行注册（推荐）：

```bash
claude mcp add --transport stdio pa-memory -- npx -y pa-memory-mcp --source claude_code
```

**Windows 备用写法**：把 `--` 后的命令换成 `cmd /c npx -y pa-memory-mcp --source claude_code`。

也可以在项目根目录创建 `.mcp.json`（参考 [`skills/pa-memory/examples/claude-mcp.json`](../skills/pa-memory/examples/claude-mcp.json)）：

```json
{
  "mcpServers": {
    "pa-memory": {
      "command": "npx",
      "args": ["-y", "pa-memory-mcp", "--source", "claude_code"]
    }
  }
}
```

**安装 Skill**：将 `skills/pa-memory` 复制到 `~/.claude/skills/pa-memory/`（或项目级 `.claude/skills/pa-memory/`）。重启后运行 `/mcp` 确认 `pa-memory` 已连接，并调用 `memory_status` 验证。

---

## 4. Cursor / 其他 MCP 客户端

在客户端的 MCP 配置中加入标准 stdio 服务：

```json
{
  "mcpServers": {
    "pa-memory": {
      "command": "npx",
      "args": ["-y", "pa-memory-mcp", "--source", "mcp"]
    }
  }
}
```

Windows 客户端如无法直接启动 `npx`，改为 `command = "cmd"`、`args = ["/c", "npx", "-y", "pa-memory-mcp", "--source", "mcp"]`。也可以全局安装后直接使用 `pa-memory-mcp` 可执行文件。

CLI 参数：

```text
pa-memory-mcp [options]
  --storage-dir <path>   Memory store directory (default: PA_MEMORY_DIR or ~/.dsh/pa-memory)
  --workspace <path>     Default workspace path for context matching & recording
  --source <name>        Default source label: codex | claude_code | mcp | manual
  -h, --help             Show this help message
```

### 离线 / 本地 tarball 安装 MCP

如果不想通过 npm 下载，可在仓库根目录安装本地发布包（它已内置内核，无需其他依赖）：

```bash
npm run pack:release
npm install -g release/pa-memory-mcp-0.2.2.tgz
pa-memory-mcp --help
```

然后把上面各客户端配置里的 `command = "npx"` 与 `args = ["-y", "pa-memory-mcp", ...]` 简化为 `command = "pa-memory-mcp"`（Windows 上写 `pa-memory-mcp.cmd`，或用 `cmd /c pa-memory-mcp`）。

---

## 5. 三端共用同一份记忆

- 默认目录：`~/.dsh/pa-memory`（Windows：`%USERPROFILE%\.dsh\pa-memory`）。
- MCP 存储路径优先级：`--storage-dir` > 环境变量 `PA_MEMORY_DIR` > `~/.dsh/pa-memory`。
- DSH 插件的目录由 `cordis.patch.yml` 的 `storageDir` 决定，默认 `~/.dsh/pa-memory`。
- 要让 DSH、Claude Code、Codex 共享记忆，三者必须指向**同一个目录**。

DSH 插件与 MCP 服务各自安装了同版本的 `pa-memory-core` 内核（发布包内置），因此即使不装 DSH，MCP 也能独立运行；并发写入通过 SQLite WAL 与短事务保证安全。

### 验证

1. 在 DSH 中执行 `/memory status`，记下会话数、记忆单元数与档案数。
2. 在 Codex / Claude Code 中调用 `memory_status`，三项数字应与 DSH 一致。
3. 在 DSH 中让模型明确记住一条信息，或直接调用 `memory_bio` 保存；切到 Codex / Claude Code 调用 `memory_search` 应能检索到。

---

## 6. Embedding 自动复用（可选，默认关闭）

不配置时使用零依赖中文 FTS5 全文检索。MCP 服务按以下顺序只读识别 Embedding 配置：

1. 环境变量 `PA_MEMORY_EMBEDDING_BASE_URL`、`PA_MEMORY_EMBEDDING_MODEL`、`PA_MEMORY_EMBEDDING_API_KEY_ENV`、`PA_MEMORY_EMBEDDING_DIMENSIONS`；
2. `<storageDir>/ui-prefs.json`（与 DSH「设置 → 长期记忆」中保存的配置保持一致）；
3. 未配置时自动回退纯 FTS5。

API Key 只从 `~/.dsh/.credentials.yaml` 的 `refs:` 或对应环境变量读取，**不会向 stdout、日志或 MCP 客户端输出密钥明文**。

在 DSH 设置页选择硅基流动免费预设 `BAAI/bge-m3`（不要误选收费的 Pro 版本）或任意 OpenAI 兼容 Embeddings 接口即可热生效。

---

## 7. MCP 暴露的能力

### 7 个工具

| 工具 | 作用 |
|---|---|
| `memory_context` | 获取热上下文基线（画像、协作规则、Bio、档案目录、匹配工作区档案与近期原话） |
| `memory_search` | 混合检索，支持 `exclude_session_id` |
| `memory_open` | 展开活态专题档案 |
| `memory_read_turns` | 按 `[session_id, start_turn..end_turn]` 直读逐字原文（单次硬上限 10 轮 / 3200 字） |
| `memory_bio` | 显式 `save / update / forget`（仅用户明确要求时调用） |
| `memory_record` | 将关键结论追加写入 Layer 0 `raw_turns`，供后续 Dreaming 统一整理 |
| `memory_status` | 查看库规模、Embedding 状态与累计调用统计 |

### Resources

- `pa-memory://hot-context` — 当前热上下文基线（Markdown）
- `pa-memory://dossier/<slug>` — 单份活态专题档案完整 Markdown

协议：stdio JSON-RPC 2.0，同时兼容 newline-delimited JSON 与 `Content-Length` 帧头；支持 MCP 协议版本 `2025-03-26` 与 `2024-11-05`。

---

## 8. 排障与卸载

| 现象 | 处理 |
|---|---|
| DSH 插件页提示找不到 `dsh-pa-memory` | 检查网络、插件安装源；或在离线环境用 `release/dsh-pa-memory-0.2.2.tgz` 的绝对路径安装 |
| DSH 装完没出现「长期记忆」 | 确认 Node ≥ 22.19、DSH ≥ 0.4.0-rc.1，插件已启用，彻底退出并重启 DSH |
| MCP 客户端连不上 | 先运行 `npx -y pa-memory-mcp --help` 确认能启动；Windows 改用 `cmd /c npx ...` 或全局安装后用 `pa-memory-mcp` |
| 三端数字不一致 | 打印各自的存储路径（`memory_status` / `/memory status`），确认没有 `PA_MEMORY_DIR` 或 `--storage-dir` 指向别处 |
| 记忆没更新 | 自动 Dreaming 默认停聊 5 分钟后触发，且短寒暄/纯报错可能被噪音闸门跳过；可在 DSH 执行 `/memory dream` |

**卸载**：

- DSH：插件页移除 `dsh-pa-memory`；
- Codex / Claude Code / 其他 MCP：移除对应的 MCP 配置条目，以及复制的 `pa-memory` Skill 目录；
- **卸载不会删除记忆库**。要彻底清空请删除 `~/.dsh/pa-memory/`；备份则直接复制该目录。

---

## 9. 数据会发到哪里

记忆默认只保存在本地 SQLite。以下情况会把内容发给你配置的模型服务：

- DSH 的 Dreaming 整理会发送待整理会话内容给当前模型（或指定的独立整理模型）；
- 开启 Embedding 后，新增/查询的文本会发送给对应的 Embedding 服务；
- Claude Code / Codex 调用 MCP 后，返回的记忆片段会作为工具结果进入该客户端模型的上下文。

当前尚未实现出境前自动脱敏与隐私分级。不要把 API Key、证件号、银行卡号等敏感信息粘贴进对话。详见[主 README：隐私与数据](../README.md#隐私与数据)。

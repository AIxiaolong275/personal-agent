# pa-memory-mcp

**本地共享长期记忆的标准 stdio MCP 服务。** Claude Code、Codex CLI、Cursor 等客户端通过它与 DSH 读写同一份 `~/.dsh/pa-memory/memory.db`。

[主仓库 README](../../README.md) · [跨工具接入指南](../../docs/cross-tool-setup.md) · [Apache-2.0](../../LICENSE)

## 特性

- **一个内核**：内置同版本的 `pa-memory-core`，无需单独安装内核或克隆仓库。
- **一份记忆库**：默认 `~/.dsh/pa-memory/memory.db`（SQLite WAL），与 DSH 插件 `dsh-pa-memory` 完全共享，可并发读写。
- **零第三方运行时依赖**：只用 Node.js 内置模块与 `node:sqlite`。
- **双帧协议**：同时兼容 newline-delimited JSON 与 `Content-Length` 帧头；支持 MCP 协议版本 `2025-03-26` 与 `2024-11-05`。
- **7 个工具 + 2 类 Resources**：`memory_context`、`memory_search`、`memory_open`、`memory_read_turns`、`memory_bio`、`memory_record`、`memory_status`；`pa-memory://hot-context`、`pa-memory://dossier/<slug>`。
- **Embedding 自动复用**：按「环境变量 → `<storageDir>/ui-prefs.json` → 纯 FTS5」只读识别；Key 从 `~/.dsh/.credentials.yaml` 的 `refs:` 或环境变量读取，不输出明文。

## 安装与配置

环境要求：**Node.js ≥ 22.19**（推荐 Node 24）。

```bash
npx -y pa-memory-mcp --help
```

离线或固定版本也可以在仓库根目录执行 `npm install -g release/pa-memory-mcp-0.2.2.tgz`，然后把各客户端配置中的 `npx -y pa-memory-mcp` 换成 `pa-memory-mcp`。

**Codex CLI**（`~/.codex/config.toml`）：

```toml
[mcp_servers.pa_memory]
command = "npx"
args = ["-y", "pa-memory-mcp", "--source", "codex"]
```

**Claude Code**：

```bash
claude mcp add --transport stdio pa-memory -- npx -y pa-memory-mcp --source claude_code
```

完整说明（含 Windows 备用写法、Cursor、Skill 安装与排障）见 [`docs/cross-tool-setup.md`](../../docs/cross-tool-setup.md)。

## CLI 参数

```text
pa-memory-mcp [options]
  --storage-dir <path>   Memory store directory (default: PA_MEMORY_DIR or ~/.dsh/pa-memory)
  --workspace <path>     Default workspace path for context matching & recording
  --source <name>        Default source label: codex | claude_code | mcp | manual
  -h, --help             Show this help message
```

存储路径优先级：`--storage-dir` > `PA_MEMORY_DIR` > `~/.dsh/pa-memory`。

## 数据与隐私

- MCP 服务本身不调用模型；检索、展档案、读原文全部在本地完成。
- 返回的记忆片段会作为工具结果进入所连接客户端的模型上下文，受该客户端的数据策略约束。
- 当前未实现出境前自动脱敏与隐私分级；不要把密钥、证件号、银行卡号等敏感信息写入对话。
- 卸载或移除 MCP 配置不会删除 `~/.dsh/pa-memory/`。

## 开发

```bash
npm install
npm run build
npx tsc -p tsconfig.tests.json
npm test
npm run pack:release
```

## 许可证

[Apache-2.0](../../LICENSE)

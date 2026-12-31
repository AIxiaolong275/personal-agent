# dsh-pa-memory · 长期记忆插件（v0.2.1）

面向 **DeepSeek Harness（DSH 0.4+）** 的本地优先个人长期记忆插件。

## 主要功能

- **零额外费用日常对话**：热上下文在会话前缀固定注入（`interpolate: false`，支持前缀缓存命中），日常聊天 0 次额外模型调用。
- **跨对话可视化记忆浏览器**（「设置 → 长期记忆」）：总览与费用、活态档案、记忆明细（按标签筛选 + 一键看逐字原文）、零费检索测试、会话噪音拦截记录、显式 Bio、永久遗忘墓碑、密钥与设置。
- **通用联动 `dsh-cost-meter`**：自动识别当前 DSH 使用的 `provider / model` 与 `dsh-cost-meter` 中的币种、峰谷价表及套餐设置（支持 Qwen / 智谱 / Kimi / MiniMax / 火山 / SCNet / 百度 / 腾讯等多厂商，不写死单一服务商）；未安装 `dsh-cost-meter` 时自动回退内置多厂商官方参考价。
- **DSH 凭据库安全填密钥**：可在「设置」页直接输入 Embedding（推荐硅基流动免费版 `BAAI/bge-m3`）或独立整理模型 API Key，安全写入 `~/.dsh/.credentials.yaml` `refs:`，页面仅回显脱敏摘要，支持热生效与一键测试连接。
- **防垃圾后台整理（Dreaming）**：空闲后自动整理未提炼会话（默认 5 分钟），先过 0-LLM 噪音闸门（纯安装插件、简短寒暄直接跳过，0 Token）。
- **4 个极简按需工具**：`memory_search`（带 `excludeSessionId` 防自回声）、`memory_open`、`memory_read_turns`、`memory_bio`（仅用户明确要求时调用）。
- **白盒镜像 + 永久墓碑**：自动导出 Markdown 到 `~/.dsh/pa-memory/mirror/`；`forget` 写入永久墓碑并全链路删除/打码防复活。

## 跨工具共享（Codex / Claude Code / 其他 MCP）

本插件底层基于 `@pa/memory-core`，可通过仓库内的 **`@pa/memory-mcp`** 与 **`skills/pa-memory`** 让 Codex、Claude Code 等 MCP 客户端直接共享同一份 `~/.dsh/pa-memory/memory.db`。接入步骤见 [跨工具接入指南](../../docs/cross-tool-setup.md)。

## 隐私说明（当前边界）

- 已实现：所有记忆默认保存在本地 SQLite，不绑定单一云端厂商；`forget` 写入永久墓碑并全链路打码防复活；密钥写入 DSH 凭据库不落明文到 `ui-prefs.json`。
- 待完善（P0 下一阶段）：出境前本地正则/词表自动脱敏、`正常 / 仅本地 / 无痕` 三档隐私分级与旧库敏感信息扫描导出。

## 常用斜杠命令

- `/memory status`：查看记忆库数量、Embedding 状态、累计 Token 与费用/额度估算
- `/memory search <问题>`：零成本本地检索
- `/memory open <slug>`：展开指定活态档案
- `/memory dream`：手动触发后台整理
- `/memory forget <关键词>`：永久遗忘并写入墓碑
- `/memory refresh`：刷新 Markdown 镜像并清空热上下文缓存

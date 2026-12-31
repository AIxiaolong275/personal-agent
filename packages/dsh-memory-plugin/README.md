<img src="assets/icon.svg" alt="dsh-pa-memory" width="64" height="64" align="right">

# dsh-pa-memory

**Personal Agent 的 DeepSeek Harness 插件：把长期记忆变成 DSH 的原生能力。**

版本 **0.2.2** · [主仓库 README](../../README.md) · [English](../../README.en.md) · [Apache-2.0](../../LICENSE)

---

`dsh-pa-memory` 在 DSH 里做四件事：自动记录对话原话；把稳定前缀热上下文注入每个新会话；注册 4 个按需记忆工具和 `/memory` 斜杠命令；在「设置 → 长期记忆」提供一个 6 标签页的管理面板。它内置同版本的 `pa-memory-core` 内核，与 `pa-memory-mcp`（Claude Code / Codex CLI 等客户端）读写同一份 `~/.dsh/pa-memory/memory.db`。

## 安装

前置条件：**Node.js ≥ 22.19**（推荐 Node 24）、**DSH ≥ 0.4.0-rc.1**。

### DSH Desktop / Web（推荐）

1. 打开 DSH → 侧栏 **插件** → **添加插件** → **安装第三方插件**。
2. 在「包名或地址」中输入 `dsh-pa-memory`，点击 **安装**。
3. 按提示重启 DSH。
4. 打开 **设置 → 长期记忆**，或在对话中输入 `/memory status` 验证。

插件包自带 `pa-memory-core`，不需要克隆仓库或单独安装依赖。离线环境可先运行 `npm run pack:release`，再把 `release/dsh-pa-memory-0.2.2.tgz` 的绝对路径粘贴到同一个输入框。

### DSH Web / CLI

```bash
dsh plugin --profile web add dsh-pa-memory
```

安装后重启 `dsh web`。桌面应用的 `desktop` profile 由应用管理，请在桌面端插件页内操作，不要用命令行直接管理。

### 从旧版本地 link 安装迁移

在插件页卸载现有的 `dsh-pa-memory`，再按上方步骤用包名重新安装并重启。记忆库位于 `~/.dsh/pa-memory/`，不在插件目录中，不会随卸载丢失。

## 主要功能

- **热上下文注入（0 额外模型调用）**：通过 `systemPrompt.section()` 以 `order: 50`、`interpolate: false` 注入稳定前缀，可命中 Prompt Cache；子 Agent 会话自动跳过。
- **4 个按需工具**：`memory_search`（带 `excludeSessionId` 防自回声）、`memory_open`、`memory_read_turns`（单次硬上限 10 轮 / 3200 字）、`memory_bio`（仅在用户明确要求时调用）。
- **被动采集 Layer 0**：监听会话事件，仅采集主会话用户与助手正文，显式剔除 `thinking` / `reasoning` 块。
- **空闲 Dreaming**：默认停聊 5 分钟后增量整理未提炼会话；先过 0-LLM 噪音闸门，再调用模型提炼记忆单元并合并活态档案。
- **6 标签页管理面板**：总览与费用 / 活态档案 / 记忆明细 / 检索测试 / 会话·遗忘 / 设置。
- **费用与凭据**：只读联动 `dsh-cost-meter` 统计记忆模块独立费用/额度，未安装时回退内置多厂商参考价；API Key 写入 DSH 凭据库 `~/.dsh/.credentials.yaml` 的 `refs:`，`ui-prefs.json` 不落明文。
- **永久遗忘**：`forget` 在单个事务内删除派生记忆、打码原文并写入防复活墓碑。

## 管理面板与命令

**设置 → 长期记忆**：

| 标签页 | 能做什么 |
|---|---|
| 总览与费用 | 会话/原文/单元/档案/噪音拦截统计、最近 Dreaming 时间、记忆模块独立 Token 与费用/额度估算 |
| 活态档案 | 查看当前定稿、硬口径锁、演进时间线与已知空白 |
| 记忆明细 | 按标签与关键词筛选，展开背后的逐字原文 |
| 检索测试 | 不经模型、0 Token 测试查询的召回结果与排序 |
| 会话 / 遗忘 | 会话提炼/拦截状态、显式 Bio、墓碑与手动永久遗忘 |
| 设置 | Dreaming 开关与空闲阈值、费用口径、Embedding / 独立整理模型配置与连通测试 |

**斜杠命令**：`/memory status`、`/memory search <词>`、`/memory open <slug>`、`/memory dream [--force]`、`/memory forget <词>`、`/memory refresh`。

## 配置

绝大多数选项在管理面板中修改，保存到 `<storageDir>/ui-prefs.json` 并热生效。常用静态配置（`cordis.patch.yml`）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `true` | 启用/停用插件 |
| `storageDir` | `~/.dsh/pa-memory` | 记忆库目录（留空跟随 `DSH_HOME`） |
| `autoDreamEnabled` | `true` | 空闲后自动整理 |
| `autoDreamIdleMs` | `300000` | 空闲触发阈值（毫秒） |
| `dreamingProvider` / `dreamingModel` | `""` | 后台整理模型（留空跟随宿主默认） |
| `dreamingBaseUrl` | `""` | 独立整理模型的 OpenAI 兼容 Endpoint |
| `dreamingApiKeyEnv` | `""` | 独立整理模型密钥在凭据库/环境变量中的名字 |
| `billingMode` | `auto` | `auto` / `official_cny` / `plan_quota` |
| `recentWindowDays` | `21` | 热上下文近期原话窗口天数 |
| `coreProfileMaxChars` | `5500` | 长期综合画像字符上限 |

完整字段与 YAML 示例见[主仓库配置文档](../../README.md#配置)。

**Embedding（可选）**：默认只走本地中文 FTS5。若需要语义召回，在设置页选择硅基流动免费预设 `BAAI/bge-m3`（不要误选收费的 Pro 版本），或填写任意 OpenAI 兼容 Embeddings 接口并保存 Key。MCP 服务会自动复用这里的配置与凭据。

## 数据与隐私边界

- 记忆库：`~/.dsh/pa-memory/memory.db`（SQLite WAL）；Markdown 镜像：`~/.dsh/pa-memory/mirror/`；偏好：`ui-prefs.json`。
- 卸载插件不会删除记忆库；要彻底清空请删除 `~/.dsh/pa-memory/`，或使用 `/memory forget <词>`。
- **Dreaming 会把待整理会话内容发送给你配置的模型**（默认跟随 DSH 当前模型，也可单独配置专用 Provider/Endpoint）；Embedding 开启后会把文本发给对应服务。
- 当前**尚未实现**出境前自动脱敏与三档隐私分级（P0 路线图）；不要把密钥、证件号、银行卡号等敏感信息粘贴进对话。
- 详细说明与已知限制见[主 README：隐私与数据](../../README.md#隐私与数据)和[兼容性与已知限制](../../README.md#兼容性与已知限制)。

## 与 Claude Code / Codex 共享记忆

同一份记忆库也由标准 stdio MCP 服务 [`pa-memory-mcp`](../memory-mcp) 提供：Claude Code、Codex CLI、Cursor 等客户端可以读写与 DSH 完全相同的记忆。配置方法与验证步骤见 [`docs/cross-tool-setup.md`](../../docs/cross-tool-setup.md)。

## 开发

```bash
npm install
npm run build
npx tsc -p tsconfig.tests.json
npm test
npm run pack:release
```

`dsh-pa-memory` 的发布包通过 `bundledDependencies` 内置同版本的 `pa-memory-core`；修改内核后请同步升级三个包版本并重新打包。

## 许可证

[Apache-2.0](../../LICENSE)

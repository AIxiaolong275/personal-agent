# 给 AI 编码助手的仓库说明

本文件面向 Claude Code、Codex、DSH、Cursor 等 AI 编码助手。修改本仓库前请先阅读。

---

## 仓库定位

**Personal Agent（PA）** 是长在 **DSH 0.4+** 与标准 **MCP** 之上的**模块化个人智能体升级套件**。完整蓝图、红线和模块优先级以 [`VISION.md`](VISION.md) 为准，当前进度以 [`TODO.md`](TODO.md) 为准。

**当前唯一已发布并进入 Beta 的模块**是 P0 的跨工具长期记忆系统（`pa-memory` v0.2.2）：
- `pa-memory-core`：零运行时依赖的三层记忆引擎（Node 内置 `node:sqlite` + WAL + 中文 FTS5 + 可选 Embedding + Dreaming + 墓碑 + Markdown 镜像 + 导入器）。
- `dsh-pa-memory`：DSH 0.4+ 原生插件（v0.2.2，含零构建 6 标签页 Web UI、凭据库读写、只读联动 `dsh-cost-meter`；发布包内置同版本内核）。
- `pa-memory-mcp`：零依赖 stdio MCP Server（v0.2.2，兼容 newline-delimited JSON 与 `Content-Length`；发布包内置同版本内核）。
- `skills/pa-memory`：面向 Codex / Claude Code 的通用记忆调用纪律 Skill 与配置模板。

**不要把 Personal Agent 等同于记忆插件。** 除 `pa-memory` 外，深度思考增强、通用性格与弱模型行为矫正、多插件冲突调度治理、自由主线/项目空间/并发对话治理、主动任务、跨平台连接器、Intelligent UI/AI 原生办公等均为 P0–P2 的规划或设计方向，尚未发布；不得在文档或代码中写成已上线能力。README / VISION / TODO 的定位必须保持一致。

---

## 目录地图

```text
.
├── packages/
│   ├── memory-core/          # 统一记忆核心库（零运行时依赖）
│   ├── dsh-memory-plugin/    # DSH 0.4+ 插件（含 client.js 零构建 UI 与 web-routes.ts）
│   └── memory-mcp/           # 零依赖 stdio MCP Server（pa-memory-mcp）
├── skills/
│   └── pa-memory/            # 通用 Skill（SKILL.md）与 Codex/Claude 配置模板
├── docs/
│   ├── architecture.md       # 真实落地架构说明
│   ├── memory.md             # 三层记忆引擎技术说明
│   └── cross-tool-setup.md   # 多端接入与 AI 自动安装提示词
├── scripts/                  # 本地冒烟脚本
├── tests/                    # Node 原生测试套件
├── README.md / README.en.md  # 中英文入口文档（当前已发布的长期记忆模块）
├── VISION.md                 # Personal Agent 全局蓝图与定位（修改文档前必读）
└── TODO.md                   # 优先级路线图（含评测、发布清单与明确不做）
```

---

## 构建、类型检查与测试命令

环境要求：**Node.js `>= 22.19.0`**（推荐 Node 24）。

```bash
npm install
npm run build                  # 构建 memory-core / dsh-memory-plugin / memory-mcp
npm run typecheck              # TypeScript 项目引用检查
npx tsc -p tsconfig.tests.json # 编译测试套件
npm test                       # 运行 node --test dist-tests/*.test.js
npm run pack:release           # 生成 release/ 下三个可独立安装的 .tgz（校验捆入内核与 LICENSE）
```

修改任何源码后，必须重新运行 `npm run build`、`npx tsc -p tsconfig.tests.json` 与 `npm test`，并附带真实命令输出。

---

## 不能破坏的核心不变量

1. **零运行时重依赖与单包可装**：`pa-memory-core` 保持零第三方运行时依赖，直接使用 Node 内置 `node:sqlite`；不引入需要 Python / C++ 编译的原生包。`dsh-pa-memory` 与 `pa-memory-mcp` 的发布包必须通过 `bundledDependencies` 内置与依赖声明同版本的 `pa-memory-core`，禁止使用 `file:../` 本地依赖；改动内核后同步升级三个包的版本号并运行 `npm run pack:release`。
2. **SQLite WAL 并发安全**：DSH 与 MCP 进程会并发访问同一份 `memory.db`，所有写入保持短事务，禁止破坏 WAL 或长时间持锁。
3. **DSH Cordis 严格 Proxy 规范**：在 `dsh-memory-plugin` 中，严禁在未 `ctx.inject([...], scope => ...)` 的顶层作用域访问可选服务（如 `llm`、`workingDirectory`）；工具注册保持同步纯 JSON Schema（不要在属性内部写非法 `required: true`，不要留未捕获异步 `.then()` 触发 root fiber 崩盘）。
4. **热上下文前缀缓存稳定**：注入 `systemPrompt` 时必须保持 `interpolate: false`，不把高频抖动字段塞进稳定前缀。
5. **原始证据与派生理解分离**：每条记忆绑定真实 `[session:turn]` 与说话人（`U@` / `A@`）；禁止把未确认的助手输出伪装成用户事实或拍板决定。
6. **永久防复活墓碑**：`forget` 操作必须同步删除关联记忆、脱敏打码对应原文并写入 `tombstones`，防止重跑 Dreaming 复活。
7. **防自回声**：`memory_search` 保留 `excludeSessionId` 过滤能力。
8. **不硬编码单一服务商或本地用户路径**：费用/额度统计保持通用只读联动 `dsh-cost-meter`（含多厂商官方参考价兜底）；API Key 只写入 `~/.dsh/.credentials.yaml`，绝不落明文到 `ui-prefs.json` 或日志。

---

## 公开仓库隐私与防泄密铁律

- **严禁提交**：真实姓名、学校、公司、个人联系方式、聊天导出 JSON/MD、本地数据库 `*.db`、本机绝对用户名路径、API Key / Token（`sk-`、`gho_`、`ghp_` 等）。
- **文档与代码一致**：没有真实运行结果与验证证据，不得宣称功能已完成；不要把 `TODO.md` 中 P0–P2 规划写成已上线能力。
- **不复制 AGPL 或受限许可证代码**；本仓库采用 Apache-2.0。

---

## 修改流程

1. 先阅读相关包的源码与对应测试，确认现有实现再动笔。
2. 改动保持小而清晰，避免顺手重构无关文件。
3. 完成修改后运行构建与测试，报告改了什么、验证输出和已知风险。
4. 涉及文档更新时，同步核对相对链接有效性及隐私扫描结果。
5. 涉及项目定位、路线图或 README / VISION / TODO 的修改：先读 `VISION.md` 与 `TODO.md`，复述理解并给出具体改法，等用户确认后再改、再推送；不得把 P0–P2 规划写成已上线。

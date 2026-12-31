# Personal Agent TODO & 路线图

> 原则：**用真实使用痛点驱动优先级**，不把设想写成已完成；一次只稳扎稳打做好一块。

---

## 已完成并进入实测（v0.2.1）

- [x] **`@pa/memory-core` 统一记忆核心**
  - SQLite + WAL + 中文 bigram/trigram FTS5 全文检索 + 可选 Embedding 混合检索接口
  - 前缀缓存热上下文（`core_profile` + `situation_playbook` + `bio` + 档案目录 + 近期 21 天原话窗口）
  - 4 个零模型费核心工具（`memory_search` 含防自回声过滤、`memory_open`、`memory_read_turns` 硬截断、`memory_bio`）
  - 0-LLM 噪音闸门 + `U@`/`A@` 防串味护栏 + 超长单轮无截断分段 + 离线 Dreaming 批处理
  - 永久防复活墓碑 `forget` + 白盒 Markdown 镜像 + ChatGPT / DeepSeek / Markdown 导入器
- [x] **`dsh-pa-memory` DSH 插件（v0.2.1）**
  - 严格 Cordis Proxy 兼容、同步纯 JSON Schema 工具注册、`interpolate: false` 热上下文注入
  - 零构建 6 标签页 Web 管理面板（总览与费用 / 活态档案 / 记忆明细 / 检索测试 / 会话与遗忘 / 设置）
  - 安全写入 DSH 原生凭据库（`~/.dsh/.credentials.yaml`）并支持 Embedding 热切换与一键测连通
  - 通用只读联动 `dsh-cost-meter`（多厂商官方定价 / 币种 / 套餐额度自动适配，无 `cost-meter` 时回退内置多厂商官方价）
- [x] **`@pa/memory-mcp` 跨工具 stdio MCP Server（v0.2.1）**
  - 零新增运行时依赖，暴露 7 个 MCP 工具与档案 Resources，与 DSH 共享同一份 `~/.dsh/pa-memory/memory.db`
- [x] **`skills/pa-memory` 通用 Skill 与配置模板**
  - 提供 Codex / Claude Code 即抄即用 `SKILL.md`、`codex-config.toml`、`claude-mcp.json` 与接入文档

---

## P0 — 记忆模块实测与收口

- [ ] 在 DSH + Codex / Claude Code 中真实连续使用 **1~2 周**，记录增量合并错误、误召回、漏召回与噪音漏网案例
- [ ] 在「设置 → Embedding」接入硅基流动免费版 **`BAAI/bge-m3`**（切勿用收费的 `Pro/BAAI/bge-m3`），回填向量并实测对比纯语义换说法召回率
- [ ] 优化提炼细节：补强 `dossier.metricLocks`（硬口径锁）结构化抽取与超长汇总轮次的事实切分
- [ ] **隐私三层方案**（待启动）：
  - [ ] 出境前本地脱敏（0-LLM 正则：身份证 / 手机号 / 邮箱 / 银行卡 / `sk-...` Key + 用户自定义敏感词表）
  - [ ] 三档隐私分级（`正常` 可提炼可跨对话 / `仅本地` 绝不发云端 Dreaming / `无痕` 不入库）
  - [ ] 旧库敏感信息扫描器 + 一键脱敏清洗与脱敏迁移档案导出
- [ ] 核对并将更新后的 `README.md`、`TODO.md` 与源码同步至 GitHub `AIxiaolong275/personal-agent`（由用户手动确认推送）

---

## P1 — 底座治理与日常高频体验

- [ ] **插件治理（用插件管插件）**
  - [ ] 盘点各插件往 `systemPrompt` 注入的字符数、注册的工具数量与排序位置
  - [ ] 支持按场景 Preset（闲聊 / 编码开发 / 调研文档）一键精简无关插件工具与提示词
  - [ ] 支持覆写/精简单个插件的提示词及调整注入顺序，控制上下文成本
- [ ] **对话 / 项目空间 + 复用 `dsh-schedule` 的定时路由**
  - [ ] 无文件夹「自由主线」（隐式托管 `~/.dsh/pa-home`），聊成项目后一键绑定真实目录
  - [ ] 项目身份证 `project_id`（Git 根提交 / `.pa-project.json` 锚点 / NTFS 目录 ID），文件夹改名或挪盘不断链
  - [ ] 长期不活跃项目自动折叠归档，并联动暂停其下的定时核查任务
  - [ ] 在 DSH 原生 `@deepseek-ai/dsh-schedule` 上套薄增强层：0-Token 预检 + 去重账本 + 办完闭环 + 通用定时（汇率/新闻/比赛）与项目定时分流 + 可选飞书推送（全程保留 DSH 原生透明过程）
  - [ ] AI 辅助自动 Fork 并发（基于原生 `subagent_fork`）+ 上下文 ~93% 防失忆交接提醒与模板

---

## P2 — 行为监工与屏幕自由挂件

- [ ] **行为信号 + 节点对账监工 + 三态模式锁**（取代脆性正则抓偷懒词）
  - [ ] `讨论 / 执行 / 交付审查` 三态模式锁（讨论期工具层硬拦写文件与修改命令）
  - [ ] 死循环与假完成硬校验（同错重复 ≥2 次或无进展自动强停 + 杀后台任务 + 提示音；宣称完成前核查真实校验退出码）
  - [ ] 关键节点独立三方对账审查（仅喂原始需求 + 真实 `git diff` / 产物 + 真实运行输出）
- [ ] **DSH 屏幕自由挂件（Overlay Widget）**
  - [ ] 轻量可拖拽/可缩放/可关闭的页面悬浮层，支持一句话挂倒计时、任务进度条或小工具，与 `intelligent-ui` 卡片互补

---

## 明确不做（已主动砍掉）

- ~~重型自研 Office `.mjs` 排版引擎~~（又慢又丑，非当前刚需）
- ~~重造独立 cron 定时调度器~~（直接复用 DSH 内置 `@deepseek-ai/dsh-schedule`）
- ~~纯正则扫 `mock/skip/hardcode` 抓偷懒词监工~~（误报漏报都太高）
- ~~云端强绑定重 VM~~（坚持本地优先、模型可替换、低成本）

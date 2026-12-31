# 三层记忆引擎说明

本文记录 **`pa-memory-core`** 当前已实现的存储结构、检索流水线、后台 Dreaming 规则与遗忘机制。

---

## 1. 三层模型与核心表结构

数据库文件默认位于 `~/.dsh/pa-memory/memory.db`（开启 `WAL`、`foreign_keys = ON`、`busy_timeout = 5000`），所有表与索引由 `packages/memory-core/src/storage/database.ts` 初始化。

| 层级 | SQLite 表 | 作用 |
|---|---|---|
| **Layer 0 · 原始对话** | `sessions`、`raw_turns`、`raw_turns_fts` | 不可变的对话底稿，记录 `session_id`、`turn_idx`、发言角色（`U` / `A`）、时间戳、是否已脱敏打码及中文 FTS5 分词 |
| **Layer 1 · 记忆单元 / 显式 Bio / 种子池 / 墓碑** | `memory_units`、`memory_units_fts`、`bio_items`、`seed_pool`、`seed_pool_fts`、`tombstones` | 原子记忆单元（含标签、说话人、认知状态、有效时间、关联档案、可选向量 BLOB）、用户显式 Bio、待沉淀种子池与永久防复活墓碑 |
| **Layer 2 · 活态专题档案** | `dossiers`、`dossiers_fts`、`dossier_links` | 围绕持续演进的主题与项目维护结构化定稿（`current_state`、`metric_locks_json`、`timeline_json`、`open_gaps_json`、`aliases_json`、`situation_triggers_json`）及档案间关联 |
| **元数据** | `meta_kv` | 热画像、协作规则、累计 Token / LLM 调用统计等运行时键值 |

同时，每次整理或执行 `/memory refresh` 时，都会把可读内容导出到 `~/.dsh/pa-memory/mirror/` 作为白盒 Markdown 镜像。

---

## 2. 日常 0 额外模型费：热上下文装配

`hot-context/assembler.ts` 与 `hot-context/recent-window.ts` 将以下内容组装为稳定前缀，并在 DSH 中以 `interpolate: false` 注入：

1. 核心画像（`core_profile`）与场景协作规则（`situation_playbook`）；
2. 活跃的用户显式 `bio_items`；
3. 活态专题档案目录（标题、`slug`、触发关键词，不含全文）；
4. 近期 21 天原话窗口（保留最新关键交互，避免模型对最近聊过的事像失忆一样）。

因此，**日常新开会话不需要先调一次模型做摘要或检索**，且稳定前缀可直接命中模型的 Prompt Cache。

---

## 3. 混合本地检索与防爆原文回读

检索完全在本地 SQLite 内完成（**0 外部 LLM 调用**）：

1. **中文分词（`retrieval/tokenizer.ts`）**：针对中文生成 bigram / trigram token 写入 FTS5 `unicode61` 虚表，避免英文分词器搜不准中文。
2. **双路召回**：默认走 FTS5 全文检索；配置任意 OpenAI-compatible Embedding（例如硅基流动免费版 `BAAI/bge-m3`）后，自动叠加本地向量余弦相似度并融合排序。
3. **1 跳档案关联与防自回声**：命中记忆单元后可关联所属活态档案，并支持传入 `excludeSessionId` 过滤当前会话自身内容，避免模型把刚才自己说的话当“历史记忆”召回。
4. **硬截断原文回读（`memory_read_turns`）**：按 `[session_id, start_turn..end_turn]` 读回逐字原话，单次硬上限 **10 轮 / 3200 字**，并返回 `next_start_turn` 供按需翻页，防止撑爆上下文窗口。

---

## 4. 离线 Dreaming 与防垃圾护栏

`dreaming/` 模块在空闲时（DSH 默认 5 分钟）或手动执行 `/memory dream` 时增量运行：

1. **0-LLM 噪音闸门（`noise-gate.ts`）**：在调用任何整理模型之前，先用本地规则过滤短寒暄、纯安装插件/贴报错堆栈等低价值会话，直接标记 `noise_skipped = 1` 并跳过（**0 Token**）。
2. **无截断超长轮次分段**：超长单轮汇总会被拆分为有界片段逐段提炼，避免静默丢尾。
3. **防串味护栏（`guardrails.ts`）**：强制绑定真实 `turn_refs` 坐标与说话人角色（`U@` vs `A@`），禁止将未确认的助手输出伪装成用户事实或拍板决定；过期且未验证的计划自动标记 `[EXPIRED_PLAN]`。
4. **幂等与增量**：基于 `sessions.content_hash` 与 `distilled_at` 避免重复整理未变动会话。

---

## 5. 永久防复活墓碑（`storage/tombstone.ts`）

执行遗忘（`/memory forget <关键词>` 或 `memory_bio({ action: "forget" })`）时，系统在事务内同步完成：

1. 将匹配规则写入 `tombstones`（支持 `exact`、`substring`、`session_id`）；
2. 级联删除命中的 `memory_units`、`seed_pool`、`bio_items` 与对应 FTS5 索引；
3. 对包含敏感片段的 `raw_turns` 原文执行脱敏打码并标记 `redacted = 1`；
4. 后续重跑 Dreaming 或导入旧记录时自动检查 `tombstones`，确保已遗忘内容**不会重新复活**。

---

## 6. 冷启动历史导入（`importers/`）

- `json-importer.ts`：支持导入 ChatGPT 对话导出 JSON 与 DeepSeek 导出，按 `content_hash` 去重写入 Layer 0。
- `markdown-importer.ts`：支持导入结构化 Markdown 迁移档案或个人笔记，供离线 Dreaming 提炼冷启动画像与专题档案。

---

## 7. 当前已知待强化项（规划见 `TODO.md`）

- 进一步提升 `dossier.metric_locks_json`（硬口径锁）的自动抽取稳定度与超长汇总轮次切分粒度；
- 增加出境前本地正则/词表自动脱敏与 `正常 / 仅本地 / 无痕` 三档隐私分级（P0）；
- 在真实多周连续增量使用下持续评估 FTS5 与 `BAAI/bge-m3` 混合检索的召回/误召表现。

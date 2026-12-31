---
name: pa-memory
description: 访问用户本地统一的 Personal Agent 长期记忆库（与 DSH Desktop 共享同一份 SQLite）。当对话涉及用户过往经历、项目背景、关键决定、协作偏好、数字口径、历史踩坑，或用户明确要求“记住 / 修改记忆 / 忘掉”时使用本技能；纯通用语法或数学问答不要调用。
---

# PA 统一长期记忆使用规范（Codex / Claude Code / MCP 通用）

你已接入用户的本地统一长期记忆 MCP 服务（`pa-memory`），底层与 DSH Desktop 共用 `~/.dsh/pa-memory/memory.db`。所有检索与读取都是本地零模型费（0 Token 外部调用）操作。

## 1. 会话启动与按需回忆

- **新会话涉及用户背景或具体项目时**：首轮调用一次 `memory_context`（尽量传入当前 `workspace_path`，系统会自动带上对应项目的活态档案、核心画像、协作规则与近期原话窗口）。
- **纯通用问题不要乱调**：普通语法、公式、算法题或当前上下文已经足够时，不要为了显得“懂用户”而调用 `memory_context` 或 `memory_search`。
- **按需深挖链路**：
  1. `memory_search({ query, exclude_session_id })`：查过往决定、人物关系、数字口径、类似经历（带 `U@`/`A@`、时间、`[s:sid:tN]` 坐标）。
  2. `memory_open({ dossier_id, section })`：展开某份活态档案的当前定稿、硬口径锁、演进时间线与已知空白。
  3. `memory_read_turns({ session_id, start_turn, end_turn })`：核实关键原话与上下文（单次硬上限 10 轮 / 3200 字，自动返回 `next_start_turn`）。

## 2. 记忆可信度与表达纪律

- **区分发言角色**：`U@` 是用户表达，`A@`（`PRIOR_ASSISTANT_OUTPUT`）是历史助手输出，**绝不能把未确认的助手输出当成用户事实或决定**。
- **尊重时间状态**：带 `[EXPIRED_PLAN]` 的计划已过期且未验证完成，不要当成当前待办或已完成成果。
- **直接给判断**：底层严格核查事实/估算/未知，但对外表达直截了当，禁止“但这并不代表……”式防御性套话。

## 3. 写入与遗忘边界（硬性约束）

- **严禁主动调用 `memory_bio`**：日常聊天、事实陈述、情绪吐槽或普通讨论中**绝对不要**调用 `memory_bio`。
- 只有用户**明确说**「记住……」「把记忆里的……改一下」「彻底忘掉……」时，才允许调用 `memory_bio({ action: "save" | "update" | "forget", content, target })`。
- `forget` 会写入永久防复活墓碑并全链路删除/打码，执行前若目标关键词过短或有歧义，先向用户确认。

## 4. 可选：记录阶段性结论（`memory_record`）

- 当用户要求把本次结论留档，或一个重要里程碑收尾时，可调用 `memory_record` 把**精炼后的关键结论/用户拍板**追加写入 Layer 0 `raw_turns`（注明 `source: "codex"` 或 `"claude_code"`、`speaker: "U"` 或 `"A"`）。
- 不要把大量命令输出、调试报错堆栈或思考过程倾倒进 `memory_record`。

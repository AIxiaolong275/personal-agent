import type { MemoryDatabase } from '../storage/database.js';
import { containsTombstone } from '../storage/tombstone.js';
import { buildRecentWindow } from './recent-window.js';

export interface HotContextOptions {
  workspacePath?: string;
  excludeSessionId?: string;
  coreProfileMaxChars?: number;
  recentWindowDays?: number;
  recentWindowMaxSessions?: number;
  recentWindowMaxChars?: number;
}

const USAGE_RULES = `## 记忆使用规则
- 若当前问题涉及过往经历、决定、偏好、数字口径、项目演进，或遇到类似社区/合作/比赛评估情景，先调用 \`memory_search(query)\` 核查历史，不要凭常识臆测。
- 通用知识问答或当前上下文已足够时不要调用 \`memory_search\`。
- 需要完整原话或核对细节时调用 \`memory_read_turns\`；需要某专题完整定稿与口径锁时调用 \`memory_open\`。
- **严禁主动调用 \`memory_bio\`**：只有用户明确说“记住/改一下/忘掉”时才允许调用。
- 表达原则：底层严格区分事实/计划/推断/助手输出，但回答时直接给清晰判断，仅在不确定性真实影响决策时点出，禁用“但这并不代表…”式防御性套话。`;

/**
 * Assemble the stable prefix hot-context block injected into DSH systemPrompt.
 * Within a single session, callers should cache this output per session.id to maximize KV prefix cache hits.
 */
export function assembleHotContext(
  db: MemoryDatabase,
  now: Date,
  options: HotContextOptions = {},
): string {
  const coreMax = options.coreProfileMaxChars ?? 5500;
  const tombstones = db.listTombstones();
  const blocks: string[] = ['# 长期协作记忆（热上下文）', USAGE_RULES];

  // 1. Long-term core profile + situation triggers + active bio
  const profileParts: string[] = [];
  const coreProfile = (db.getMeta('core_profile_text') ?? '').trim();
  const playbook = (db.getMeta('situation_playbook_text') ?? '').trim();
  const activeBios = db
    .listActiveBioItems()
    .filter((b) => !containsTombstone(b.content, tombstones));

  if (coreProfile) {
    profileParts.push(`### 长期综合画像\n${coreProfile}`);
  }
  if (playbook) {
    profileParts.push(`### 情景触发检索索引（无关键词联想导航）\n${playbook}`);
  }
  if (activeBios.length > 0) {
    const bioLines = activeBios.map((b) => `- ${b.content}`).join('\n');
    profileParts.push(`### 显式 Bio 规则\n${bioLines}`);
  }

  // Compact active dossier directory (1 line per dossier for cross-domain awareness)
  const dossiers = db.listDossiers(40);
  if (dossiers.length > 0) {
    const dirLines = dossiers.slice(0, 25).map((d) => {
      const brief = d.currentState.replace(/\s+/g, ' ').trim().slice(0, 56);
      const triggers = d.situationTriggers.length > 0 ? ` [触发: ${d.situationTriggers.slice(0, 2).join('/')}]` : '';
      return `- \`${d.slug}\` ${d.title}${brief ? `：${brief}` : ''}${triggers}`;
    });
    profileParts.push(`### 活态档案目录（按需用 memory_open 展开）\n${dirLines.join('\n')}`);
  }

  if (profileParts.length > 0) {
    const joined = profileParts.join('\n\n');
    const clipped = joined.length > coreMax ? `${joined.slice(0, coreMax - 12)}\n…(已截断)` : joined;
    blocks.push(`## 长期背景与规则\n${clipped}`);
  }

  // 2. Workspace-matched dossier snapshot (bridges Chat & Code automatically)
  if (options.workspacePath) {
    const wsDossiers = db.findDossiersByWorkspace(options.workspacePath).slice(0, 2);
    if (wsDossiers.length > 0) {
      const wsLines = wsDossiers.map((d) => {
        const metrics = d.metricLocks.slice(0, 3).map((m) => `${m.metric}=${m.value}`).join('；');
        return `- **${d.title}** (\`${d.slug}\`)：${d.currentState.slice(0, 220)}${metrics ? ` | 口径: ${metrics}` : ''}`;
      });
      blocks.push(`## 当前工作区关联项目\n${wsLines.join('\n')}`);
    }
  }

  // 3. Recent verbatim conversation window (0 LLM cost)
  const recent = buildRecentWindow(db, now, {
    days: options.recentWindowDays ?? 21,
    maxSessions: options.recentWindowMaxSessions ?? 40,
    maxChars: options.recentWindowMaxChars ?? 8000,
    excludeSessionId: options.excludeSessionId,
  });
  blocks.push(`## 近期对话原话窗\n${recent}`);

  return blocks.join('\n\n');
}

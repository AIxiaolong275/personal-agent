import type { MemoryDatabase } from '../storage/database.js';
import type { MarkdownMirror } from '../storage/markdown-mirror.js';
import { containsTombstone, forgetByPattern } from '../storage/tombstone.js';
import { renderDossierMarkdown } from '../storage/markdown-mirror.js';
import { hybridMemorySearch } from '../retrieval/search.js';
import type { EmbeddingProvider, LlmClient, ToolResult } from '../types.js';

export interface ToolHandlersContext {
  db: MemoryDatabase;
  mirror?: MarkdownMirror;
  embedding?: EmbeddingProvider;
  llm?: LlmClient;
  enableQueryDistill?: boolean;
  queryDistillThresholdChars?: number;
  searchMaxChars?: number;
  searchMaxResults?: number;
  now: () => Date;
  onHotContextInvalidated?: () => void;
}

export async function handleMemorySearch(
  ctx: ToolHandlersContext,
  args: { query: string; excludeSessionId?: string },
  signal?: AbortSignal,
): Promise<ToolResult> {
  const result = await hybridMemorySearch({
    db: ctx.db,
    query: args.query,
    now: ctx.now(),
    excludeSessionId: args.excludeSessionId,
    maxResults: ctx.searchMaxResults ?? 24,
    maxChars: ctx.searchMaxChars ?? 3800,
    embedding: ctx.embedding,
    llm: ctx.llm,
    enableQueryDistill: ctx.enableQueryDistill ?? false,
    queryDistillThresholdChars: ctx.queryDistillThresholdChars ?? 4500,
    signal,
  });
  return {
    text: result.text,
    truncated: result.truncated,
    meta: { count: result.count },
  };
}

export function handleMemoryOpen(
  ctx: ToolHandlersContext,
  args: { dossier_id: string; section?: 'all' | 'current' | 'metrics' | 'timeline' | 'gaps' },
): ToolResult {
  const maxChars = 4000;
  const dossier = ctx.db.getDossier(args.dossier_id.trim());
  if (!dossier) {
    return { text: `未找到档案: ${args.dossier_id}` };
  }

  const section = args.section ?? 'all';
  let text = '';

  if (section === 'all') {
    text = renderDossierMarkdown(ctx.db, dossier);
  } else if (section === 'current') {
    text = `# ${dossier.title}（${dossier.slug}）\n\n## 当前定稿 / 现行状态\n${dossier.currentState || '（暂无）'}`;
  } else if (section === 'metrics') {
    const lines = dossier.metricLocks.map(
      (m) => `- **${m.metric}**: ${m.value}（口径: ${m.scope}${m.denominator ? ` | 分母: ${m.denominator}` : ''}）`,
    );
    text = `# ${dossier.title} · 硬口径锁\n\n${lines.length ? lines.join('\n') : '（暂无）'}`;
  } else if (section === 'timeline') {
    const lines = dossier.timeline.map(
      (t) => `- **${t.date}** ${t.kind ? `[${t.kind}] ` : ''}${t.event}${t.reason ? ` — ${t.reason}` : ''}`,
    );
    text = `# ${dossier.title} · 时间线与演进\n\n${lines.length ? lines.join('\n') : '（暂无）'}`;
  } else if (section === 'gaps') {
    text = `# ${dossier.title} · 未核实设想与空白\n\n${
      dossier.openGaps.length ? dossier.openGaps.map((g) => `- ${g}`).join('\n') : '（暂无）'
    }`;
  }

  const truncated = text.length > maxChars;
  return {
    text: truncated ? `${text.slice(0, maxChars)}\n... (已按预算截断，请指定 section 分段查看)` : text,
    truncated,
    meta: { dossierId: dossier.id, slug: dossier.slug },
  };
}

export function handleMemoryReadTurns(
  ctx: ToolHandlersContext,
  args: { session_id: string; start_turn: number; end_turn?: number },
): ToolResult {
  const MAX_TURNS = 10;
  const MAX_CHARS = 3200;

  const session = ctx.db.getSession(args.session_id.trim());
  if (!session) {
    return { text: `未找到会话: ${args.session_id}` };
  }

  const start = Math.max(0, Math.floor(args.start_turn));
  const requestedEnd = typeof args.end_turn === 'number' ? Math.floor(args.end_turn) : start + MAX_TURNS - 1;
  const end = Math.min(requestedEnd, start + MAX_TURNS - 1);

  const tombstones = ctx.db.listTombstones();
  const turns = ctx.db.getRawTurns(session.id, start, end);
  if (turns.length === 0) {
    return { text: `会话 ${session.id} 在 [${start}..${end}] 区间无记录。` };
  }

  const header = `[raw turns] ${session.title} (${session.id}) [${start}..${end}]`;
  const lines: string[] = [header];
  let usedChars = header.length;
  let lastIncluded = start - 1;
  let truncated = false;

  for (const t of turns) {
    const body = t.redacted || containsTombstone(t.content, tombstones, session.id)
      ? '[REDACTED_BY_USER]'
      : t.content.trim();
    const prefix = `\n--- [t${t.turnIdx}] ${t.speaker}@${t.timestamp.slice(0, 16)} ---\n`;
    const entry = `${prefix}${body}`;

    if (usedChars + entry.length > MAX_CHARS && lastIncluded >= start) {
      truncated = true;
      break;
    }
    if (usedChars + entry.length > MAX_CHARS) {
      const remain = Math.max(200, MAX_CHARS - usedChars - prefix.length - 40);
      lines.push(`${prefix}${body.slice(0, remain)}\n…(单轮过长已截断)`);
      lastIncluded = t.turnIdx;
      truncated = true;
      break;
    }
    lines.push(entry);
    usedChars += entry.length;
    lastIncluded = t.turnIdx;
  }

  const hasMoreAfter = ctx.db.getRawTurns(session.id, lastIncluded + 1, lastIncluded + 1).length > 0;
  if (truncated || hasMoreAfter) {
    lines.push(`\n[next_start_turn: ${lastIncluded + 1}]`);
  }

  return {
    text: lines.join('\n'),
    truncated: truncated || hasMoreAfter,
    meta: { sessionId: session.id, startTurn: start, lastTurn: lastIncluded },
  };
}

export function handleMemoryBio(
  ctx: ToolHandlersContext,
  args: { action: 'save' | 'update' | 'forget'; content: string; target?: string },
): ToolResult {
  const nowIso = ctx.now().toISOString();
  const content = (args.content ?? '').trim();
  const target = (args.target ?? '').trim();

  if (args.action === 'save') {
    if (!content) return { text: '保存内容不能为空。' };
    const tombstones = ctx.db.listTombstones();
    if (containsTombstone(content, tombstones)) {
      return { text: '该内容匹配永久遗忘规则，已拒绝写入。' };
    }
    const item = ctx.db.addBioItem(content, nowIso);
    ctx.mirror?.syncAll(ctx.db);
    ctx.onHotContextInvalidated?.();
    return { text: `已保存显式记忆 [${item.id}]: ${item.content}` };
  }

  if (args.action === 'update') {
    const match = target || content;
    if (!match || !content) return { text: '更新需要提供 target（定位旧条目）和 content（新内容）。' };
    const updated = ctx.db.updateBioItem(match, content, nowIso);
    if (!updated) return { text: `未找到匹配的显式记忆条目: ${match}` };
    ctx.mirror?.syncAll(ctx.db);
    ctx.onHotContextInvalidated?.();
    return { text: `已更新显式记忆 [${updated.id}]: ${updated.content}` };
  }

  if (args.action === 'forget') {
    const pattern = target || content;
    if (!pattern) return { text: '遗忘操作必须指定明确的 target 或 content。' };
    const report = forgetByPattern(ctx.db, pattern, 'substring', 'user_explicit_forget', nowIso);
    ctx.mirror?.syncAll(ctx.db);
    ctx.onHotContextInvalidated?.();
    return {
      text:
        `已彻底遗忘并写入永久墓碑 "${report.tombstone.pattern}"：` +
        `删除单元 ${report.deletedUnits}，Bio ${report.deletedBio}，点子 ${report.deletedSeeds}，` +
        `删除档案 ${report.deletedDossiers}，清洗档案 ${report.cleanedDossiers}，打码原文 ${report.redactedTurns} 轮。`,
      meta: report as unknown as Record<string, unknown>,
    };
  }

  return { text: `未知 action: ${String(args.action)}` };
}

import type { MemoryDatabase } from '../storage/database.js';
import { containsTombstone } from '../storage/tombstone.js';
import type { RawTurnRecord, TombstoneRecord } from '../types.js';

export interface RecentWindowOptions {
  days?: number;
  maxSessions?: number;
  maxChars?: number;
  excludeSessionId?: string;
}

function truncateClean(text: string, maxLen: number): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= maxLen) return oneLine;
  return `${oneLine.slice(0, maxLen - 1)}…`;
}

/**
 * 0-LLM deterministic recent-conversation verbatim window (modeled after OpenAI's ~8K-12K recent block).
 * Prioritizes exact user utterances + session title/date, letting temporary noise naturally roll out after 2-3 weeks.
 */
export function buildRecentWindow(
  db: MemoryDatabase,
  now: Date,
  options: RecentWindowOptions = {},
): string {
  const days = options.days ?? 21;
  const maxSessions = options.maxSessions ?? 40;
  const maxChars = options.maxChars ?? 8000;
  const sinceIso = new Date(now.getTime() - days * 86_400_000).toISOString();
  const tombstones: TombstoneRecord[] = db.listTombstones();

  const sessions = db
    .listRecentSessions(sinceIso, maxSessions + 5)
    .filter((s) => s.id !== options.excludeSessionId)
    .slice(0, maxSessions);

  if (sessions.length === 0) {
    return '（近期无其他对话记录）';
  }

  const sections: string[] = [];
  let usedChars = 0;

  for (const session of sessions) {
    if (containsTombstone(session.title, tombstones, session.id)) continue;
    const turns: RawTurnRecord[] = db
      .getRawTurns(session.id)
      .filter((t) => !t.redacted && !containsTombstone(t.content, tombstones, session.id));
    if (turns.length === 0) continue;

    const dateStr = session.updatedAt.slice(0, 10);
    const header = `### ${dateStr} · ${truncateClean(session.title, 60)} (${session.id})`;
    const lines: string[] = [header];

    // Prioritize verbatim user messages (newest + earliest key lines), plus brief first/last assistant head
    const userTurns = turns.filter((t) => t.speaker === 'U');
    const selectedUserTurns =
      userTurns.length <= 6
        ? userTurns
        : [...userTurns.slice(0, 2), ...userTurns.slice(-4)];

    for (const ut of selectedUserTurns) {
      lines.push(`- U[t${ut.turnIdx}]: ${truncateClean(ut.content, 200)}`);
    }

    const lastAssistant = [...turns].reverse().find((t) => t.speaker === 'A');
    if (lastAssistant) {
      lines.push(`- A[t${lastAssistant.turnIdx}]: ${truncateClean(lastAssistant.content, 110)}`);
    }

    const block = lines.join('\n');
    const projected = usedChars + block.length + 2;
    if (projected > maxChars && sections.length > 0) {
      break;
    }
    sections.push(block.length > maxChars ? `${block.slice(0, maxChars - 1)}…` : block);
    usedChars = projected;
  }

  if (sections.length === 0) {
    return '（近期无可用对话记录）';
  }
  return sections.join('\n\n');
}

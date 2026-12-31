import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { type MemoryDatabase, sha256Hex } from '../storage/database.js';
import type { SessionSource, Speaker } from '../types.js';

export interface ImportReport {
  skippedDuplicate: boolean;
  sessionId: string;
  title: string;
  turnsImported: number;
  source: SessionSource;
}

function normalizeIsoTimestamp(raw: unknown, fallbackIso: string): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // DeepSeek exports use Unix epoch seconds (float, e.g. 1792156045.948)
    const ms = raw > 1e12 ? raw : raw * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof raw !== 'string' || !raw.trim()) return fallbackIso;
  const trimmed = raw.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    const ms = num > 1e12 ? num : num * 1000;
    return new Date(ms).toISOString();
  }
  // ChatGPT exporter format often uses "2026/9/17 12:00:38" or "9/17/2026 12:00:35"
  const normalized = trimmed.replace(/\//g, '-');
  const parsed = Date.parse(normalized);
  if (Number.isNaN(parsed)) return fallbackIso;
  return new Date(parsed).toISOString();
}

function extractDeepSeekMessageContent(msg: Record<string, unknown>): string {
  // Real DeepSeek web export stores message content inside `fragments[]`
  if (Array.isArray(msg.fragments)) {
    const parts: string[] = [];
    for (const frag of msg.fragments) {
      if (!frag || typeof frag !== 'object') continue;
      const f = frag as Record<string, unknown>;
      const type = String(f.type ?? '').toUpperCase();
      // Skip internal THINK chain-of-thought fragments so private CoT never pollutes memory
      if (type === 'THINK') continue;
      if (type === 'FILE' && Array.isArray(f.files)) {
        const names = f.files
          .map((file) => (file && typeof file === 'object' ? String((file as Record<string, unknown>).file_name ?? '').trim() : ''))
          .filter(Boolean);
        if (names.length > 0) {
          parts.push(`[Attachment: ${names.join(', ')}]`);
        }
        continue;
      }
      if ((type === 'REQUEST' || type === 'RESPONSE' || type === 'TEXT' || !type) && typeof f.content === 'string') {
        const text = f.content.trim();
        if (text) parts.push(text);
      }
    }
    return parts.join('\n').trim();
  }
  return String(msg.content ?? '').trim();
}

function mapChatGptRole(role: unknown): Speaker | null {
  const r = String(role ?? '').toLowerCase();
  if (r === 'prompt' || r === 'user') return 'U';
  if (r === 'response' || r === 'assistant') return 'A';
  return null;
}

function mapDeepSeekRole(role: unknown): Speaker | null {
  const r = String(role ?? '').toUpperCase();
  if (r === 'USER') return 'U';
  if (r === 'ASSISTANT') return 'A';
  return null;
}

interface ParsedConversation {
  title: string;
  source: SessionSource;
  createdAt: string;
  updatedAt: string;
  turns: Array<{ speaker: Speaker; content: string; timestamp: string }>;
}

/**
 * Parse ChatGPT Exporter JSON or DeepSeek web export JSON into normalized turns.
 */
export function parseConversationExport(data: unknown, fallbackTitle = 'Imported Session'): ParsedConversation {
  const nowIso = new Date().toISOString();
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid JSON export payload');
  }

  const obj = data as Record<string, unknown>;

  // Format 1: ChatGPT Exporter ({ metadata, messages: [{ role, say, time }] })
  if (Array.isArray(obj.messages)) {
    const meta = (obj.metadata ?? {}) as Record<string, unknown>;
    const dates = (meta.dates ?? {}) as Record<string, unknown>;
    const title = String(meta.title ?? fallbackTitle).trim() || fallbackTitle;
    const createdAt = normalizeIsoTimestamp(dates.created, nowIso);
    const updatedAt = normalizeIsoTimestamp(dates.updated, createdAt);

    const turns: Array<{ speaker: Speaker; content: string; timestamp: string }> = [];
    for (const rawMsg of obj.messages) {
      if (!rawMsg || typeof rawMsg !== 'object') continue;
      const m = rawMsg as Record<string, unknown>;
      const speaker = mapChatGptRole(m.role);
      if (!speaker) continue;
      const content = String(m.say ?? m.content ?? '').trim();
      if (!content) continue;
      turns.push({ speaker, content, timestamp: normalizeIsoTimestamp(m.time, updatedAt) });
    }
    return { title, source: 'chatgpt_export', createdAt, updatedAt, turns };
  }

  // Format 2: DeepSeek Export ({ chat_session, chat_messages: [{ role, content, inserted_at }] })
  if (Array.isArray(obj.chat_messages)) {
    const cs = (obj.chat_session ?? {}) as Record<string, unknown>;
    const title = String(cs.title ?? fallbackTitle).trim() || fallbackTitle;
    const createdAt = normalizeIsoTimestamp(cs.inserted_at, nowIso);
    const updatedAt = normalizeIsoTimestamp(cs.updated_at, createdAt);

    const turns: Array<{ speaker: Speaker; content: string; timestamp: string }> = [];
    for (const rawMsg of obj.chat_messages) {
      if (!rawMsg || typeof rawMsg !== 'object') continue;
      const m = rawMsg as Record<string, unknown>;
      const speaker = mapDeepSeekRole(m.role);
      if (!speaker) continue;
      const content = extractDeepSeekMessageContent(m);
      if (!content) continue;
      turns.push({ speaker, content, timestamp: normalizeIsoTimestamp(m.inserted_at, updatedAt) });
    }
    return { title, source: 'deepseek_export', createdAt, updatedAt, turns };
  }

  throw new Error('Unsupported conversation export JSON format');
}

/**
 * Import a parsed JSON export into MemoryDatabase with content-hash deduplication.
 * Importing identical exports (even renamed or re-exported with a new export timestamp) produces 0 duplicates.
 */
export function importConversationObject(
  db: MemoryDatabase,
  data: unknown,
  options?: { fallbackTitle?: string; workspacePath?: string | null },
): ImportReport {
  const parsed = parseConversationExport(data, options?.fallbackTitle);
  const canonicalPayload = JSON.stringify({
    title: parsed.title,
    turns: parsed.turns.map((t) => [t.speaker, t.content]),
  });
  const contentHash = sha256Hex(canonicalPayload);

  const existing = db.findSessionByHash(contentHash);
  if (existing) {
    return {
      skippedDuplicate: true,
      sessionId: existing.id,
      title: existing.title,
      turnsImported: 0,
      source: parsed.source,
    };
  }

  const sessionId = `${parsed.source === 'chatgpt_export' ? 'cgpt' : 'ds'}_${contentHash.slice(0, 12)}`;
  const effectiveCreated = parsed.turns[0]?.timestamp ?? parsed.createdAt;
  const effectiveUpdated = parsed.turns[parsed.turns.length - 1]?.timestamp ?? parsed.updatedAt;

  db.runInTransaction(() => {
    db.upsertSession({
      id: sessionId,
      title: parsed.title,
      source: parsed.source,
      workspacePath: options?.workspacePath ?? null,
      contentHash,
      createdAt: effectiveCreated,
      updatedAt: effectiveUpdated,
    });
    parsed.turns.forEach((turn, idx) => {
      db.appendRawTurn({
        sessionId,
        turnIdx: idx,
        speaker: turn.speaker,
        content: turn.content,
        timestamp: turn.timestamp,
      });
    });
  });

  return {
    skippedDuplicate: false,
    sessionId,
    title: parsed.title,
    turnsImported: parsed.turns.length,
    source: parsed.source,
  };
}

export function importConversationFile(
  db: MemoryDatabase,
  filePath: string,
  options?: { workspacePath?: string | null },
): ImportReport {
  const raw = readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw) as unknown;
  const fallbackTitle = basename(filePath).replace(/\.json$/i, '');
  return importConversationObject(db, data, { fallbackTitle, workspacePath: options?.workspacePath });
}

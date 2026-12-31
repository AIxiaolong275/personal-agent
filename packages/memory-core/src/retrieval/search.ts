import { cosineSimilarity, type MemoryDatabase } from '../storage/database.js';
import { containsTombstone } from '../storage/tombstone.js';
import { buildFtsQuery, extractLiteralTerms } from './tokenizer.js';
import type {
  DossierRecord,
  EmbeddingProvider,
  LlmClient,
  MemoryTag,
  MemoryUnitRecord,
  SeedItemRecord,
  Speaker,
  TombstoneRecord,
} from '../types.js';

export interface SearchHitLine {
  kind: 'unit' | 'dossier' | 'seed' | 'raw_excerpt';
  label: string;
  ref: string;
  speaker: Speaker | 'D';
  isoDate: string;
  relative: string;
  text: string;
  score: number;
  expired?: boolean;
}

export interface SearchOptions {
  db: MemoryDatabase;
  query: string;
  now: Date;
  excludeSessionId?: string;
  maxResults?: number;
  maxChars?: number;
  embedding?: EmbeddingProvider;
  llm?: LlmClient;
  enableQueryDistill?: boolean;
  queryDistillThresholdChars?: number;
  signal?: AbortSignal;
}

export function formatRelativeTime(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMs = Math.max(0, nowMs - ts);
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays === 0) return 'today';
  if (diffDays < 30) return `-${diffDays}d`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `-${diffMonths}mo`;
  const diffYears = Math.floor(diffDays / 365);
  return `-${diffYears}y`;
}

function formatDateOnly(iso: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  return m?.[1] ?? iso.slice(0, 10);
}

function literalMatchBoost(text: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  const lower = text.toLowerCase();
  let boost = 0;
  for (const term of terms) {
    if (lower.includes(term)) {
      boost += /\d/.test(term) ? 2.2 : term.length >= 3 ? 1.5 : 0.8;
    }
  }
  return boost;
}

function tagWeight(tag: MemoryTag): number {
  switch (tag) {
    case 'USER_CORRECTION':
      return 1.35;
    case 'USER_CONSTRAINT':
      return 1.25;
    case 'USER_FACT':
      return 1.15;
    case 'USER_PREFERENCE':
      return 1.1;
    case 'USER_PLAN':
      return 1.0;
    case 'PRIOR_ASSISTANT_OUTPUT':
      return 0.92;
  }
}

function extractExcerptAroundTerms(content: string, terms: string[], radius = 120): string {
  const clean = content.replace(/\s+/g, ' ').trim();
  if (clean.length <= radius * 2 + 20) return clean;
  const lower = clean.toLowerCase();
  let bestPos = 0;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      bestPos = idx;
      break;
    }
  }
  const start = Math.max(0, bestPos - Math.floor(radius * 0.6));
  const end = Math.min(clean.length, start + radius * 2);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

export function formatSearchLine(hit: SearchHitLine): string {
  const expiredTag = hit.expired ? ' [EXPIRED_PLAN]' : '';
  const body = hit.text.replace(/\s+/g, ' ').trim();
  return `- [${hit.label}]${expiredTag} [${hit.ref}] ${hit.speaker}@${hit.isoDate}, ${hit.relative}: ${body}`;
}

function packHitsWithinBudget(hits: SearchHitLine[], maxResults: number, maxChars: number): {
  text: string;
  count: number;
  truncated: boolean;
} {
  if (hits.length === 0) {
    return { text: '[memory search]\n（未找到相关记忆）', count: 0, truncated: false };
  }

  const header = '[memory search]';
  const lines: string[] = [header];
  let usedChars = header.length;
  let truncated = false;
  let count = 0;

  for (const hit of hits) {
    if (count >= maxResults) {
      truncated = true;
      break;
    }
    const line = formatSearchLine(hit);
    const added = line.length + 1;
    if (usedChars + added > maxChars && count > 0) {
      truncated = true;
      break;
    }
    lines.push(line);
    usedChars += added;
    count++;
  }

  if (truncated) {
    lines.push(`... (已按预算截断，如需原文细节请调用 memory_read_turns 或 memory_open)`);
  }

  return { text: lines.join('\n'), count, truncated };
}

/**
 * Hybrid search across:
 * 1. memory_units (BM25/FTS5 + optional vector cosine + literal boost + epistemic/recency weight)
 * 2. dossiers (FTS5 + 1-hop dossier_links expansion for cross-domain recall)
 * 3. seed_pool (FTS5)
 * 4. raw_turns (FTS5 excerpt fallback so rare exact details like "235号 / 32间" are never lost)
 */
export async function hybridMemorySearch(options: SearchOptions): Promise<{
  text: string;
  hits: SearchHitLine[];
  count: number;
  truncated: boolean;
}> {
  const {
    db,
    query,
    now,
    excludeSessionId,
    maxResults = 24,
    maxChars = 3800,
    embedding,
    llm,
    enableQueryDistill = false,
    queryDistillThresholdChars = 4500,
    signal,
  } = options;

  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return { text: '[memory search]\n（查询为空）', hits: [], count: 0, truncated: false };
  }

  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  // Always apply 0-token temporal expiry before serving search results
  db.expireStalePlans(nowIso);

  const tombstones: TombstoneRecord[] = db.listTombstones();
  const ftsQuery = buildFtsQuery(trimmedQuery);
  const literalTerms = extractLiteralTerms(trimmedQuery);
  const candidates = new Map<string, SearchHitLine>();

  const pushHit = (key: string, hit: SearchHitLine, sid?: string): void => {
    if (containsTombstone(hit.text, tombstones, sid)) return;
    const prev = candidates.get(key);
    if (!prev || hit.score > prev.score) {
      candidates.set(key, hit);
    }
  };

  // 1. memory_units FTS5
  const unitScoreMap = new Map<string, { unit: MemoryUnitRecord; score: number }>();
  if (ftsQuery) {
    for (const row of db.searchMemoryUnitsFts(ftsQuery, 45)) {
      if (row.unit.epistemicStatus === 'retracted') continue;
      const bm25Score = Math.max(0.1, -row.rank);
      const boost = literalMatchBoost(row.unit.content, literalTerms);
      const ageDays = Math.max(0, (nowMs - Date.parse(row.unit.chatTime || nowIso)) / 86_400_000);
      const recency = 1 / (1 + ageDays / 120);
      const total = (bm25Score + boost) * tagWeight(row.unit.tag) * 1.35 * (0.78 + 0.32 * recency);
      unitScoreMap.set(row.unit.id, { unit: row.unit, score: total });
    }
  }

  // Optional semantic vector boost over embedded memory_units
  if (embedding && embedding.id !== 'none' && embedding.dimensions > 0) {
    const embeddedUnits = db.listUnitsWithEmbeddings(800);
    if (embeddedUnits.length > 0) {
      try {
        const { vectors, tokens } = await embedding.embed([trimmedQuery], signal);
        db.recordUsage({ embeddingCalls: 1, embeddingTokens: tokens }, nowIso);
        const qVec = vectors[0];
        if (qVec && qVec.length > 0) {
          for (const unit of embeddedUnits) {
            if (!unit.embedding) continue;
            const sim = cosineSimilarity(qVec, unit.embedding);
            if (sim < 0.32) continue;
            const prev = unitScoreMap.get(unit.id);
            const semBoost = sim * 4.5 * tagWeight(unit.tag);
            if (prev) {
              prev.score += semBoost;
            } else {
              unitScoreMap.set(unit.id, { unit, score: semBoost });
            }
          }
        }
      } catch {
        // Degrade gracefully to lexical + link search if embedding API fails
      }
    }
  }

  for (const { unit, score } of unitScoreMap.values()) {
    const firstTurn = unit.turnRefs[0] ?? 0;
    const turnRef = unit.turnRefs.length > 1
      ? `s:${unit.sessionId}:t${firstTurn}-${unit.turnRefs[unit.turnRefs.length - 1]}`
      : `s:${unit.sessionId}:t${firstTurn}`;
    pushHit(
      `unit:${unit.id}`,
      {
        kind: 'unit',
        label: unit.tag,
        ref: turnRef,
        speaker: unit.speaker,
        isoDate: formatDateOnly(unit.chatTime),
        relative: formatRelativeTime(unit.chatTime, nowMs),
        text: unit.content,
        score,
        expired: unit.epistemicStatus === 'plan_expired_unverified',
      },
      unit.sessionId,
    );
  }

  // 2. Dossiers FTS5 + 1-hop graph links
  const matchedDossierIds = new Set<string>();
  const addDossierHit = (dossier: DossierRecord, score: number, label = 'DOSSIER'): void => {
    const summaryParts: string[] = [];
    if (dossier.currentState) summaryParts.push(dossier.currentState.replace(/\s+/g, ' ').trim());
    if (dossier.metricLocks.length > 0) {
      summaryParts.push(
        `口径: ${dossier.metricLocks.slice(0, 3).map((m) => `${m.metric}=${m.value}`).join('；')}`,
      );
    }
    const text = `${dossier.title} — ${summaryParts.join(' | ').slice(0, 220)}`;
    pushHit(`dossier:${dossier.id}`, {
      kind: 'dossier',
      label,
      ref: `d:${dossier.slug}`,
      speaker: 'D',
      isoDate: formatDateOnly(dossier.updatedAt),
      relative: formatRelativeTime(dossier.updatedAt, nowMs),
      text,
      score,
    });
  };

  if (ftsQuery) {
    for (const row of db.searchDossiersFts(ftsQuery, 6)) {
      const bm25Score = Math.max(0.1, -row.rank);
      const boost = literalMatchBoost(
        `${row.dossier.title} ${row.dossier.aliases.join(' ')} ${row.dossier.situationTriggers.join(' ')} ${row.dossier.currentState}`,
        literalTerms,
      );
      matchedDossierIds.add(row.dossier.id);
      addDossierHit(row.dossier, (bm25Score + boost) * 1.55);
    }

    // 1-hop linked dossiers for cross-domain association
    for (const dId of [...matchedDossierIds]) {
      for (const linked of db.getLinkedDossiers(dId)) {
        if (matchedDossierIds.has(linked.dossier.id)) continue;
        matchedDossierIds.add(linked.dossier.id);
        addDossierHit(linked.dossier, 1.4, `LINKED_DOSSIER:${linked.relation}`);
      }
    }
  }

  // 3. Seed pool FTS5
  if (ftsQuery) {
    for (const row of db.searchSeedsFts(ftsQuery, 6)) {
      const s: SeedItemRecord = row.seed;
      const bm25Score = Math.max(0.1, -row.rank);
      const boost = literalMatchBoost(`${s.title} ${s.content}`, literalTerms);
      pushHit(`seed:${s.id}`, {
        kind: 'seed',
        label: 'SEED_IDEA',
        ref: s.sourceRef ?? `seed:${s.id}`,
        speaker: 'U',
        isoDate: formatDateOnly(s.createdAt),
        relative: formatRelativeTime(s.createdAt, nowMs),
        text: `${s.title}：${s.content.slice(0, 140)}`,
        score: (bm25Score + boost) * 0.85,
      });
    }
  }

  // 4. Raw turns FTS5 excerpt fallback (always run when sparse OR exact literal/numeric detail query)
  const hasNumericOrSpecificLiteral = literalTerms.some((t) => /\d/.test(t) || t.length >= 3);
  if (ftsQuery && (candidates.size < 8 || hasNumericOrSpecificLiteral)) {
    const rawLimit = candidates.size < 6 ? 16 : 8;
    for (const row of db.searchRawTurnsFts(ftsQuery, rawLimit)) {
      const turn = row.turn;
      if (excludeSessionId && turn.sessionId === excludeSessionId) continue;
      if (containsTombstone(turn.content, tombstones, turn.sessionId)) continue;
      const bm25Score = Math.max(0.1, -row.rank);
      const boost = literalMatchBoost(turn.content, literalTerms);
      if (candidates.size >= 8 && boost < 1.2) continue;
      const excerpt = extractExcerptAroundTerms(turn.content, literalTerms, 120);
      pushHit(
        `raw:${turn.sessionId}:${turn.turnIdx}`,
        {
          kind: 'raw_excerpt',
          label: 'RAW_EXCERPT',
          ref: `s:${turn.sessionId}:t${turn.turnIdx}`,
          speaker: turn.speaker,
          isoDate: formatDateOnly(turn.timestamp),
          relative: formatRelativeTime(turn.timestamp, nowMs),
          text: excerpt,
          score: (bm25Score + boost) * (turn.speaker === 'U' ? 0.62 : 0.48),
        },
        turn.sessionId,
      );
    }
  }

  const ranked = [...candidates.values()].sort((a, b) => b.score - a.score);
  const rawTotalChars = ranked.reduce((acc, h) => acc + h.text.length + 48, 0);

  // Optional single-pass query-time distillation (OpenAI 5.9s style) only when enabled & large scatter
  if (enableQueryDistill && llm && ranked.length >= 6 && rawTotalChars > queryDistillThresholdChars) {
    try {
      const block = ranked
        .slice(0, 32)
        .map((h) => formatSearchLine(h))
        .join('\n');
      const res = await llm.generate({
        purpose: 'memory-query-distill',
        temperature: 0,
        maxTokens: 900,
        signal,
        messages: [
          {
            role: 'system',
            content:
              '你是检索结果精炼器。根据用户查询，从候选中保留所有与查询直接相关的精确细节（数字、名称、地点、口径、原话要求、反转时间），删去无关噪声。严格保留原有行头格式 `- [TAG] [ref] U/A@YYYY-MM-DD, -Xd: 精炼内容`，每条正文尽量不超过90字，不要改写角色U/A，不要添加任何开场白或总结。',
          },
          {
            role: 'user',
            content: `查询：${trimmedQuery}\n\n候选：\n${block}`,
          },
        ],
      });
      db.recordUsage(
        {
          llmCalls: 1,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          cachedInputTokens: res.cachedInputTokens,
        },
        nowIso,
      );
      const distilled = res.text.trim();
      if (distilled && !containsTombstone(distilled, tombstones)) {
        const capped = distilled.length > maxChars ? `${distilled.slice(0, maxChars)}\n... (已截断)` : distilled;
        return {
          text: `[memory search]\n${capped}`,
          hits: ranked.slice(0, maxResults),
          count: distilled.split('\n').filter((l) => l.trim().startsWith('- ')).length,
          truncated: distilled.length > maxChars,
        };
      }
    } catch {
      // Fall back to deterministic zero-cost packed hits
    }
  }

  const packed = packHitsWithinBudget(ranked, maxResults, maxChars);
  return {
    text: packed.text,
    hits: ranked.slice(0, packed.count),
    count: packed.count,
    truncated: packed.truncated,
  };
}

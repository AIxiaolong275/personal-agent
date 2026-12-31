import type { TombstoneMatchType, TombstoneRecord } from '../types.js';
import type { MemoryDatabase } from './database.js';

export const REDACTION_MARKER = '[REDACTED_BY_USER]';

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesTombstone(text: string, t: TombstoneRecord, sessionId?: string): boolean {
  if (!t.pattern) return false;
  if (t.matchType === 'session_id') {
    return sessionId !== undefined && sessionId === t.pattern;
  }
  const haystack = text.toLowerCase();
  const needle = t.pattern.toLowerCase();
  if (t.matchType === 'exact') {
    return haystack.trim() === needle.trim();
  }
  return haystack.includes(needle);
}

export function containsTombstone(text: string, tombstones: TombstoneRecord[], sessionId?: string): boolean {
  if (tombstones.length === 0) return false;
  return tombstones.some((t) => matchesTombstone(text, t, sessionId));
}

/**
 * Mask all text-matching tombstones before sending content to any LLM (prevents resurrection).
 */
export function maskTextForLlm(text: string, tombstones: TombstoneRecord[]): string {
  if (!text || tombstones.length === 0) return text;
  let result = text;
  for (const t of tombstones) {
    if (t.matchType === 'session_id' || !t.pattern) continue;
    const re = new RegExp(escapeRegExp(t.pattern), 'gi');
    result = result.replace(re, REDACTION_MARKER);
  }
  return result;
}

export interface ForgetReport {
  tombstone: TombstoneRecord;
  deletedUnits: number;
  deletedBio: number;
  deletedSeeds: number;
  deletedDossiers: number;
  cleanedDossiers: number;
  redactedTurns: number;
  cleanedMeta: number;
}

/**
 * Full-chain irreversible forgetting:
 * 1. Persist tombstone so future Dreaming passes never resurrect the pattern.
 * 2. Delete matching memory_units, bio_items, seed_pool entries.
 * 3. Delete or scrub matching dossiers (title/aliases -> delete dossier; body mentions -> scrub lines).
 * 4. Redact matching raw_turns and rebuild their FTS5 entries.
 * 5. Scrub matching lines from compiled meta_kv (core_profile_text / situation_playbook_text).
 */
export function forgetByPattern(
  db: MemoryDatabase,
  pattern: string,
  matchType: TombstoneMatchType,
  reason: string | null,
  nowIso: string,
): ForgetReport {
  const cleanPattern = pattern.trim();
  if (!cleanPattern) {
    throw new Error('Tombstone pattern must be non-empty');
  }

  let deletedUnits = 0;
  let deletedBio = 0;
  let deletedSeeds = 0;
  let deletedDossiers = 0;
  let cleanedDossiers = 0;
  let redactedTurns = 0;
  let cleanedMeta = 0;
  let tombstone!: TombstoneRecord;

  db.runInTransaction(() => {
    tombstone = db.addTombstone(cleanPattern, matchType, reason, nowIso);
    const matches = (text: string, sid?: string): boolean => matchesTombstone(text, tombstone, sid);
    const scrubText = (text: string): string => {
      if (!text) return text;
      const lines = text.split('\n');
      const kept = lines.filter((line) => !matches(line));
      return kept.join('\n').trim();
    };

    // 1. memory_units (include retracted too so nothing lingers)
    const allUnits = db.listMemoryUnits({ includeRetracted: true, limit: 100000 });
    for (const unit of allUnits) {
      if (matches(unit.content, unit.sessionId)) {
        db.deleteMemoryUnit(unit.id);
        deletedUnits++;
      }
    }

    // 2. bio_items
    for (const bio of db.listActiveBioItems()) {
      if (matches(bio.content)) {
        db.deleteBioItem(bio.id, nowIso);
        deletedBio++;
      }
    }

    // 3. seed_pool
    for (const seed of db.listSeeds(100000)) {
      if (matches(`${seed.title}\n${seed.content}`, seed.sourceRef ?? undefined)) {
        db.deleteSeed(seed.id);
        deletedSeeds++;
      }
    }

    // 4. dossiers
    for (const dossier of db.listDossiers(10000)) {
      const titleHit = matches(dossier.title) || matches(dossier.slug) || dossier.aliases.some((a) => matches(a));
      if (titleHit) {
        db.deleteDossier(dossier.id);
        deletedDossiers++;
        continue;
      }
      const nextState = scrubText(dossier.currentState);
      const nextMetrics = dossier.metricLocks.filter(
        (m) => !matches(`${m.metric} ${m.value} ${m.scope} ${m.denominator ?? ''}`),
      );
      const nextTimeline = dossier.timeline.filter((t) => !matches(`${t.event} ${t.reason ?? ''}`));
      const nextGaps = dossier.openGaps.filter((g) => !matches(g));
      const nextTriggers = dossier.situationTriggers.filter((s) => !matches(s));

      const changed =
        nextState !== dossier.currentState ||
        nextMetrics.length !== dossier.metricLocks.length ||
        nextTimeline.length !== dossier.timeline.length ||
        nextGaps.length !== dossier.openGaps.length ||
        nextTriggers.length !== dossier.situationTriggers.length;

      if (changed) {
        db.upsertDossier({
          id: dossier.id,
          slug: dossier.slug,
          title: dossier.title,
          parentId: dossier.parentId,
          workspacePaths: dossier.workspacePaths,
          currentState: nextState,
          metricLocks: nextMetrics,
          timeline: nextTimeline,
          openGaps: nextGaps,
          aliases: dossier.aliases,
          situationTriggers: nextTriggers,
          updatedAt: nowIso,
        });
        cleanedDossiers++;
      }
    }

    // 5. raw_turns redaction & FTS rebuild
    const sessions = db.listSessions(100000);
    for (const sess of sessions) {
      const turns = db.getRawTurns(sess.id);
      for (const turn of turns) {
        if (turn.redacted) continue;
        if (matchType === 'session_id') {
          if (sess.id === cleanPattern) {
            db.rebuildRawTurnFts(turn.id, sess.id, REDACTION_MARKER, true);
            redactedTurns++;
          }
        } else if (matches(turn.content, sess.id)) {
          const masked = maskTextForLlm(turn.content, [tombstone]);
          const isFullyRedacted = masked.trim() === REDACTION_MARKER;
          db.rebuildRawTurnFts(turn.id, sess.id, masked, isFullyRedacted || true);
          redactedTurns++;
        }
      }
    }

    // 6. meta_kv compiled hot profile & situation playbook
    for (const key of ['core_profile_text', 'situation_playbook_text']) {
      const val = db.getMeta(key);
      if (val && matches(val)) {
        const scrubbed = scrubText(val);
        db.setMeta(key, scrubbed, nowIso);
        cleanedMeta++;
      }
    }
  });

  return {
    tombstone,
    deletedUnits,
    deletedBio,
    deletedSeeds,
    deletedDossiers,
    cleanedDossiers,
    redactedTurns,
    cleanedMeta,
  };
}

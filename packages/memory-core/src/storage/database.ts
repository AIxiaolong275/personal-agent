import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tokenizeForFts } from '../retrieval/tokenizer.js';
import type {
  BioItemRecord,
  DossierLinkRecord,
  DossierRecord,
  EpistemicStatus,
  MemoryTag,
  MemoryUnitRecord,
  MetricLock,
  RawTurnRecord,
  SeedItemRecord,
  SessionRecord,
  SessionSource,
  Speaker,
  TimelineEntry,
  TombstoneMatchType,
  TombstoneRecord,
  UsageStats,
} from '../types.js';

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function slugify(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[\s/\\:*?"<>|]+/g, '-')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (cleaned) return cleaned.slice(0, 64);
  return `topic-${sha256Hex(input).slice(0, 8)}`;
}

export function encodeEmbedding(vec: Float32Array | null): Uint8Array | null {
  if (!vec) return null;
  return new Uint8Array(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function decodeEmbedding(blob: unknown): Float32Array | null {
  if (!blob) return null;
  if (blob instanceof Float32Array) return blob;
  if (blob instanceof Uint8Array) {
    const copy = new Uint8Array(blob.byteLength);
    copy.set(blob);
    return new Float32Array(copy.buffer);
  }
  return null;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export class MemoryDatabase {
  public readonly db: DatabaseSync;
  public readonly dbPath: string;
  private txDepth = 0;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.initSchema();
  }

  public close(): void {
    this.db.close();
  }

  public runInTransaction<T>(fn: () => T): T {
    if (this.txDepth > 0) {
      return fn();
    }
    this.txDepth++;
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      this.txDepth--;
    }
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        source TEXT NOT NULL,
        workspace_path TEXT,
        content_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        distilled_at TEXT,
        noise_skipped INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(content_hash);
      CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at DESC);

      CREATE TABLE IF NOT EXISTS raw_turns (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        turn_idx INTEGER NOT NULL,
        speaker TEXT NOT NULL CHECK (speaker IN ('U', 'A')),
        content TEXT NOT NULL,
        redacted INTEGER NOT NULL DEFAULT 0,
        timestamp TEXT NOT NULL,
        fts_tokens TEXT NOT NULL,
        UNIQUE(session_id, turn_idx),
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_raw_turns_session ON raw_turns(session_id, turn_idx);

      CREATE VIRTUAL TABLE IF NOT EXISTS raw_turns_fts USING fts5(
        turn_id UNINDEXED,
        session_id UNINDEXED,
        fts_tokens,
        tokenize = 'unicode61'
      );

      CREATE TABLE IF NOT EXISTS memory_units (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        turn_refs_json TEXT NOT NULL,
        tag TEXT NOT NULL,
        speaker TEXT NOT NULL CHECK (speaker IN ('U', 'A')),
        epistemic_status TEXT NOT NULL,
        content TEXT NOT NULL,
        chat_time TEXT NOT NULL,
        event_time TEXT,
        valid_until TEXT,
        dossier_id TEXT,
        superseded_by TEXT,
        embedding BLOB,
        fts_tokens TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_units_session ON memory_units(session_id);
      CREATE INDEX IF NOT EXISTS idx_units_tag ON memory_units(tag);
      CREATE INDEX IF NOT EXISTS idx_units_status ON memory_units(epistemic_status);
      CREATE INDEX IF NOT EXISTS idx_units_dossier ON memory_units(dossier_id);
      CREATE INDEX IF NOT EXISTS idx_units_valid_until ON memory_units(valid_until);

      CREATE VIRTUAL TABLE IF NOT EXISTS memory_units_fts USING fts5(
        unit_id UNINDEXED,
        fts_tokens,
        tokenize = 'unicode61'
      );

      CREATE TABLE IF NOT EXISTS dossiers (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        parent_id TEXT,
        workspace_paths_json TEXT NOT NULL DEFAULT '[]',
        current_state TEXT NOT NULL DEFAULT '',
        metric_locks_json TEXT NOT NULL DEFAULT '[]',
        timeline_json TEXT NOT NULL DEFAULT '[]',
        open_gaps_json TEXT NOT NULL DEFAULT '[]',
        aliases_json TEXT NOT NULL DEFAULT '[]',
        situation_triggers_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        mirror_hash TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_dossiers_slug ON dossiers(slug);

      CREATE VIRTUAL TABLE IF NOT EXISTS dossiers_fts USING fts5(
        dossier_id UNINDEXED,
        fts_tokens,
        tokenize = 'unicode61'
      );

      CREATE TABLE IF NOT EXISTS dossier_links (
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        relation TEXT NOT NULL,
        evidence_ref TEXT,
        PRIMARY KEY (from_id, to_id, relation),
        FOREIGN KEY (from_id) REFERENCES dossiers(id) ON DELETE CASCADE,
        FOREIGN KEY (to_id) REFERENCES dossiers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS bio_items (
        id TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleted')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS seed_pool (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        source_ref TEXT,
        created_at TEXT NOT NULL,
        fts_tokens TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS seed_pool_fts USING fts5(
        seed_id UNINDEXED,
        fts_tokens,
        tokenize = 'unicode61'
      );

      CREATE TABLE IF NOT EXISTS tombstones (
        id TEXT PRIMARY KEY,
        pattern TEXT NOT NULL,
        match_type TEXT NOT NULL CHECK (match_type IN ('exact', 'substring', 'session_id')),
        reason TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS meta_kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  // ---- Sessions ----

  public findSessionByHash(contentHash: string): SessionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE content_hash = ? LIMIT 1')
      .get(contentHash) as Record<string, unknown> | undefined;
    return row ? this.mapSession(row) : null;
  }

  public getSession(id: string): SessionRecord | null {
    const row = this.db
      .prepare('SELECT * FROM sessions WHERE id = ? LIMIT 1')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapSession(row) : null;
  }

  public upsertSession(session: {
    id: string;
    title: string;
    source: SessionSource;
    workspacePath?: string | null;
    contentHash: string;
    createdAt: string;
    updatedAt: string;
  }): SessionRecord {
    this.db
      .prepare(`
        INSERT INTO sessions (id, title, source, workspace_path, content_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          workspace_path = COALESCE(excluded.workspace_path, sessions.workspace_path),
          content_hash = excluded.content_hash,
          updated_at = excluded.updated_at
      `)
      .run(
        session.id,
        session.title,
        session.source,
        session.workspacePath ?? null,
        session.contentHash,
        session.createdAt,
        session.updatedAt,
      );
    return this.getSession(session.id)!;
  }

  public listSessions(limit = 200): SessionRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM sessions ORDER BY updated_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapSession(r));
  }

  public listPendingDreamSessions(limit = 50): SessionRecord[] {
    const rows = this.db
      .prepare(`
        SELECT * FROM sessions
        WHERE distilled_at IS NULL AND noise_skipped = 0
        ORDER BY updated_at ASC
        LIMIT ?
      `)
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapSession(r));
  }

  public markSessionDistilled(sessionId: string, nowIso: string): void {
    this.db
      .prepare('UPDATE sessions SET distilled_at = ?, noise_skipped = 0 WHERE id = ?')
      .run(nowIso, sessionId);
  }

  public markSessionNoiseSkipped(sessionId: string, nowIso: string): void {
    this.db
      .prepare('UPDATE sessions SET distilled_at = ?, noise_skipped = 1 WHERE id = ?')
      .run(nowIso, sessionId);
  }

  public markSessionDirty(sessionId: string, updatedAt: string): void {
    this.db
      .prepare('UPDATE sessions SET distilled_at = NULL, noise_skipped = 0, updated_at = ? WHERE id = ?')
      .run(updatedAt, sessionId);
  }

  public listRecentSessions(sinceIso: string, limit = 40): SessionRecord[] {
    const rows = this.db
      .prepare(`
        SELECT * FROM sessions
        WHERE updated_at >= ?
        ORDER BY updated_at DESC
        LIMIT ?
      `)
      .all(sinceIso, limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapSession(r));
  }

  private mapSession(row: Record<string, unknown>): SessionRecord {
    return {
      id: String(row.id),
      title: String(row.title),
      source: String(row.source) as SessionSource,
      workspacePath: row.workspace_path === null || row.workspace_path === undefined ? null : String(row.workspace_path),
      contentHash: String(row.content_hash),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      distilledAt: row.distilled_at === null || row.distilled_at === undefined ? null : String(row.distilled_at),
      noiseSkipped: Number(row.noise_skipped) === 1,
    };
  }

  // ---- Raw Turns ----

  public appendRawTurn(turn: {
    id?: string;
    sessionId: string;
    turnIdx: number;
    speaker: Speaker;
    content: string;
    timestamp: string;
    redacted?: boolean;
  }): RawTurnRecord {
    const existing = this.db
      .prepare('SELECT id FROM raw_turns WHERE session_id = ? AND turn_idx = ?')
      .get(turn.sessionId, turn.turnIdx) as { id: string } | undefined;

    const id = existing?.id ?? turn.id ?? `rt_${randomUUID().slice(0, 12)}`;
    const ftsTokens = tokenizeForFts(turn.content);
    const redacted = turn.redacted ? 1 : 0;

    this.runInTransaction(() => {
      if (existing) {
        this.db
          .prepare(`
            UPDATE raw_turns SET speaker = ?, content = ?, redacted = ?, timestamp = ?, fts_tokens = ?
            WHERE id = ?
          `)
          .run(turn.speaker, turn.content, redacted, turn.timestamp, ftsTokens, id);
        this.db.prepare('DELETE FROM raw_turns_fts WHERE turn_id = ?').run(id);
      } else {
        this.db
          .prepare(`
            INSERT INTO raw_turns (id, session_id, turn_idx, speaker, content, redacted, timestamp, fts_tokens)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(id, turn.sessionId, turn.turnIdx, turn.speaker, turn.content, redacted, turn.timestamp, ftsTokens);
      }
      if (!turn.redacted && ftsTokens) {
        this.db
          .prepare('INSERT INTO raw_turns_fts (turn_id, session_id, fts_tokens) VALUES (?, ?, ?)')
          .run(id, turn.sessionId, ftsTokens);
      }
    });

    return {
      id,
      sessionId: turn.sessionId,
      turnIdx: turn.turnIdx,
      speaker: turn.speaker,
      content: turn.content,
      redacted: turn.redacted === true,
      timestamp: turn.timestamp,
    };
  }

  public getRawTurns(sessionId: string, startTurn?: number, endTurn?: number): RawTurnRecord[] {
    let sql = 'SELECT * FROM raw_turns WHERE session_id = ?';
    const params: (string | number)[] = [sessionId];
    if (typeof startTurn === 'number') {
      sql += ' AND turn_idx >= ?';
      params.push(startTurn);
    }
    if (typeof endTurn === 'number') {
      sql += ' AND turn_idx <= ?';
      params.push(endTurn);
    }
    sql += ' ORDER BY turn_idx ASC';
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapRawTurn(r));
  }

  public getNextTurnIndex(sessionId: string): number {
    const row = this.db
      .prepare('SELECT MAX(turn_idx) as max_idx FROM raw_turns WHERE session_id = ?')
      .get(sessionId) as { max_idx: number | null } | undefined;
    return row && typeof row.max_idx === 'number' ? row.max_idx + 1 : 0;
  }

  public searchRawTurnsFts(ftsQuery: string, limit = 20): Array<{ turn: RawTurnRecord; rank: number }> {
    if (!ftsQuery) return [];
    const rows = this.db
      .prepare(`
        SELECT rt.*, bm25(raw_turns_fts) AS rank
        FROM raw_turns_fts
        JOIN raw_turns rt ON rt.id = raw_turns_fts.turn_id
        WHERE raw_turns_fts MATCH ? AND rt.redacted = 0
        ORDER BY rank ASC
        LIMIT ?
      `)
      .all(ftsQuery, limit) as Record<string, unknown>[];
    return rows.map((r) => ({ turn: this.mapRawTurn(r), rank: Number(r.rank ?? 0) }));
  }

  public rebuildRawTurnFts(turnId: string, sessionId: string, content: string, redacted: boolean): void {
    const ftsTokens = redacted ? '' : tokenizeForFts(content);
    this.db
      .prepare('UPDATE raw_turns SET content = ?, redacted = ?, fts_tokens = ? WHERE id = ?')
      .run(content, redacted ? 1 : 0, ftsTokens, turnId);
    this.db.prepare('DELETE FROM raw_turns_fts WHERE turn_id = ?').run(turnId);
    if (!redacted && ftsTokens) {
      this.db
        .prepare('INSERT INTO raw_turns_fts (turn_id, session_id, fts_tokens) VALUES (?, ?, ?)')
        .run(turnId, sessionId, ftsTokens);
    }
  }

  private mapRawTurn(row: Record<string, unknown>): RawTurnRecord {
    return {
      id: String(row.id),
      sessionId: String(row.session_id),
      turnIdx: Number(row.turn_idx),
      speaker: String(row.speaker) as Speaker,
      content: String(row.content),
      redacted: Number(row.redacted) === 1,
      timestamp: String(row.timestamp),
    };
  }

  // ---- Memory Units ----

  public insertMemoryUnit(unit: {
    id?: string;
    sessionId: string;
    turnRefs: number[];
    tag: MemoryTag;
    speaker: Speaker;
    epistemicStatus: EpistemicStatus;
    content: string;
    chatTime: string;
    eventTime?: string | null;
    validUntil?: string | null;
    dossierId?: string | null;
    supersededBy?: string | null;
    embedding?: Float32Array | null;
    createdAt: string;
  }): MemoryUnitRecord {
    const id = unit.id ?? `mu_${randomUUID().slice(0, 12)}`;
    const ftsTokens = tokenizeForFts(unit.content);
    const turnRefsJson = JSON.stringify(unit.turnRefs);
    const embBlob = encodeEmbedding(unit.embedding ?? null);

    this.runInTransaction(() => {
      this.db
        .prepare(`
          INSERT INTO memory_units (
            id, session_id, turn_refs_json, tag, speaker, epistemic_status,
            content, chat_time, event_time, valid_until, dossier_id, superseded_by,
            embedding, fts_tokens, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          id,
          unit.sessionId,
          turnRefsJson,
          unit.tag,
          unit.speaker,
          unit.epistemicStatus,
          unit.content,
          unit.chatTime,
          unit.eventTime ?? null,
          unit.validUntil ?? null,
          unit.dossierId ?? null,
          unit.supersededBy ?? null,
          embBlob,
          ftsTokens,
          unit.createdAt,
        );
      if (ftsTokens) {
        this.db
          .prepare('INSERT INTO memory_units_fts (unit_id, fts_tokens) VALUES (?, ?)')
          .run(id, ftsTokens);
      }
    });

    return {
      id,
      sessionId: unit.sessionId,
      turnRefs: [...unit.turnRefs],
      tag: unit.tag,
      speaker: unit.speaker,
      epistemicStatus: unit.epistemicStatus,
      content: unit.content,
      chatTime: unit.chatTime,
      eventTime: unit.eventTime ?? null,
      validUntil: unit.validUntil ?? null,
      dossierId: unit.dossierId ?? null,
      supersededBy: unit.supersededBy ?? null,
      embedding: unit.embedding ?? null,
      createdAt: unit.createdAt,
    };
  }

  public deleteMemoryUnit(id: string): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM memory_units_fts WHERE unit_id = ?').run(id);
      this.db.prepare('DELETE FROM memory_units WHERE id = ?').run(id);
    });
  }

  public markUnitSuperseded(oldId: string, newId: string): void {
    this.db
      .prepare(`UPDATE memory_units SET epistemic_status = 'retracted', superseded_by = ? WHERE id = ?`)
      .run(newId, oldId);
  }

  public updateUnitDossier(unitId: string, dossierId: string): void {
    this.db.prepare('UPDATE memory_units SET dossier_id = ? WHERE id = ?').run(dossierId, unitId);
  }

  public updateUnitEmbedding(unitId: string, embedding: Float32Array): void {
    this.db
      .prepare('UPDATE memory_units SET embedding = ? WHERE id = ?')
      .run(encodeEmbedding(embedding), unitId);
  }

  public listMemoryUnits(options?: { sessionId?: string; limit?: number; includeRetracted?: boolean }): MemoryUnitRecord[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (options?.sessionId) {
      clauses.push('session_id = ?');
      params.push(options.sessionId);
    }
    if (!options?.includeRetracted) {
      clauses.push(`epistemic_status != 'retracted'`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = options?.limit ?? 500;
    params.push(limit);
    const rows = this.db
      .prepare(`SELECT * FROM memory_units ${where} ORDER BY chat_time DESC LIMIT ?`)
      .all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapMemoryUnit(r));
  }

  public listUnitsWithEmbeddings(limit = 1000): MemoryUnitRecord[] {
    const rows = this.db
      .prepare(`
        SELECT * FROM memory_units
        WHERE embedding IS NOT NULL AND epistemic_status != 'retracted'
        ORDER BY chat_time DESC
        LIMIT ?
      `)
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapMemoryUnit(r));
  }

  public searchMemoryUnitsFts(ftsQuery: string, limit = 40): Array<{ unit: MemoryUnitRecord; rank: number }> {
    if (!ftsQuery) return [];
    const rows = this.db
      .prepare(`
        SELECT mu.*, bm25(memory_units_fts) AS rank
        FROM memory_units_fts
        JOIN memory_units mu ON mu.id = memory_units_fts.unit_id
        WHERE memory_units_fts MATCH ?
        ORDER BY rank ASC
        LIMIT ?
      `)
      .all(ftsQuery, limit) as Record<string, unknown>[];
    return rows.map((r) => ({ unit: this.mapMemoryUnit(r), rank: Number(r.rank ?? 0) }));
  }

  /**
   * 0-token deterministic temporal decay for plans/quotes past their valid_until timestamp.
   */
  public expireStalePlans(nowIso: string): number {
    const result = this.db
      .prepare(`
        UPDATE memory_units
        SET epistemic_status = 'plan_expired_unverified'
        WHERE tag = 'USER_PLAN'
          AND epistemic_status = 'plan_active'
          AND valid_until IS NOT NULL
          AND valid_until < ?
      `)
      .run(nowIso);
    return Number(result.changes ?? 0);
  }

  private mapMemoryUnit(row: Record<string, unknown>): MemoryUnitRecord {
    return {
      id: String(row.id),
      sessionId: String(row.session_id),
      turnRefs: parseJsonArray<number>(row.turn_refs_json),
      tag: String(row.tag) as MemoryTag,
      speaker: String(row.speaker) as Speaker,
      epistemicStatus: String(row.epistemic_status) as EpistemicStatus,
      content: String(row.content),
      chatTime: String(row.chat_time),
      eventTime: row.event_time === null || row.event_time === undefined ? null : String(row.event_time),
      validUntil: row.valid_until === null || row.valid_until === undefined ? null : String(row.valid_until),
      dossierId: row.dossier_id === null || row.dossier_id === undefined ? null : String(row.dossier_id),
      supersededBy: row.superseded_by === null || row.superseded_by === undefined ? null : String(row.superseded_by),
      embedding: decodeEmbedding(row.embedding),
      createdAt: String(row.created_at),
    };
  }

  // ---- Dossiers ----

  public getDossier(idOrSlug: string): DossierRecord | null {
    const row = this.db
      .prepare('SELECT * FROM dossiers WHERE id = ? OR slug = ? LIMIT 1')
      .get(idOrSlug, idOrSlug) as Record<string, unknown> | undefined;
    return row ? this.mapDossier(row) : null;
  }

  public listDossiers(limit = 200): DossierRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM dossiers ORDER BY updated_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => this.mapDossier(r));
  }

  public findDossiersByWorkspace(workspacePath: string): DossierRecord[] {
    if (!workspacePath) return [];
    const normTarget = workspacePath.replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
    return this.listDossiers(300).filter((d) =>
      d.workspacePaths.some((p) => {
        const normP = p.replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
        return normP && (normTarget === normP || normTarget.startsWith(`${normP}/`));
      }),
    );
  }

  public upsertDossier(input: {
    id?: string;
    slug: string;
    title: string;
    parentId?: string | null;
    workspacePaths?: string[];
    currentState?: string;
    metricLocks?: MetricLock[];
    timeline?: TimelineEntry[];
    openGaps?: string[];
    aliases?: string[];
    situationTriggers?: string[];
    updatedAt: string;
    mirrorHash?: string | null;
  }): DossierRecord {
    const existing = this.getDossier(input.slug);
    const id = existing?.id ?? input.id ?? `dos_${randomUUID().slice(0, 10)}`;
    const version = existing ? existing.version + 1 : 1;

    const workspacePaths = input.workspacePaths ?? existing?.workspacePaths ?? [];
    const currentState = input.currentState ?? existing?.currentState ?? '';
    const metricLocks = input.metricLocks ?? existing?.metricLocks ?? [];
    const timeline = input.timeline ?? existing?.timeline ?? [];
    const openGaps = input.openGaps ?? existing?.openGaps ?? [];
    const aliases = input.aliases ?? existing?.aliases ?? [];
    const situationTriggers = input.situationTriggers ?? existing?.situationTriggers ?? [];
    const parentId = input.parentId === undefined ? (existing?.parentId ?? null) : input.parentId;
    const mirrorHash = input.mirrorHash === undefined ? (existing?.mirrorHash ?? null) : input.mirrorHash;

    const ftsSource = [
      input.title,
      input.slug,
      ...aliases,
      ...situationTriggers,
      currentState,
      ...metricLocks.map((m) => `${m.metric} ${m.value} ${m.scope}`),
      ...timeline.map((t) => `${t.event} ${t.reason ?? ''}`),
      ...openGaps,
    ].join(' ');
    const ftsTokens = tokenizeForFts(ftsSource);

    this.runInTransaction(() => {
      if (existing) {
        this.db
          .prepare(`
            UPDATE dossiers SET
              title = ?, parent_id = ?, workspace_paths_json = ?, current_state = ?,
              metric_locks_json = ?, timeline_json = ?, open_gaps_json = ?,
              aliases_json = ?, situation_triggers_json = ?, updated_at = ?,
              version = ?, mirror_hash = ?
            WHERE id = ?
          `)
          .run(
            input.title,
            parentId,
            JSON.stringify(workspacePaths),
            currentState,
            JSON.stringify(metricLocks),
            JSON.stringify(timeline),
            JSON.stringify(openGaps),
            JSON.stringify(aliases),
            JSON.stringify(situationTriggers),
            input.updatedAt,
            version,
            mirrorHash,
            id,
          );
      } else {
        this.db
          .prepare(`
            INSERT INTO dossiers (
              id, slug, title, parent_id, workspace_paths_json, current_state,
              metric_locks_json, timeline_json, open_gaps_json, aliases_json,
              situation_triggers_json, updated_at, version, mirror_hash
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            id,
            input.slug,
            input.title,
            parentId,
            JSON.stringify(workspacePaths),
            currentState,
            JSON.stringify(metricLocks),
            JSON.stringify(timeline),
            JSON.stringify(openGaps),
            JSON.stringify(aliases),
            JSON.stringify(situationTriggers),
            input.updatedAt,
            version,
            mirrorHash,
          );
      }
      this.db.prepare('DELETE FROM dossiers_fts WHERE dossier_id = ?').run(id);
      if (ftsTokens) {
        this.db
          .prepare('INSERT INTO dossiers_fts (dossier_id, fts_tokens) VALUES (?, ?)')
          .run(id, ftsTokens);
      }
    });

    return this.getDossier(id)!;
  }

  public deleteDossier(id: string): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM dossiers_fts WHERE dossier_id = ?').run(id);
      this.db.prepare('DELETE FROM dossier_links WHERE from_id = ? OR to_id = ?').run(id, id);
      this.db.prepare('UPDATE memory_units SET dossier_id = NULL WHERE dossier_id = ?').run(id);
      this.db.prepare('DELETE FROM dossiers WHERE id = ?').run(id);
    });
  }

  public searchDossiersFts(ftsQuery: string, limit = 10): Array<{ dossier: DossierRecord; rank: number }> {
    if (!ftsQuery) return [];
    const rows = this.db
      .prepare(`
        SELECT d.*, bm25(dossiers_fts) AS rank
        FROM dossiers_fts
        JOIN dossiers d ON d.id = dossiers_fts.dossier_id
        WHERE dossiers_fts MATCH ?
        ORDER BY rank ASC
        LIMIT ?
      `)
      .all(ftsQuery, limit) as Record<string, unknown>[];
    return rows.map((r) => ({ dossier: this.mapDossier(r), rank: Number(r.rank ?? 0) }));
  }

  public addDossierLink(link: DossierLinkRecord): void {
    this.db
      .prepare(`
        INSERT OR REPLACE INTO dossier_links (from_id, to_id, relation, evidence_ref)
        VALUES (?, ?, ?, ?)
      `)
      .run(link.fromId, link.toId, link.relation, link.evidenceRef);
  }

  public getLinkedDossiers(dossierId: string): Array<{ dossier: DossierRecord; relation: string; direction: 'out' | 'in' }> {
    const outRows = this.db
      .prepare(`
        SELECT d.*, l.relation AS rel FROM dossier_links l
        JOIN dossiers d ON d.id = l.to_id
        WHERE l.from_id = ?
      `)
      .all(dossierId) as Record<string, unknown>[];
    const inRows = this.db
      .prepare(`
        SELECT d.*, l.relation AS rel FROM dossier_links l
        JOIN dossiers d ON d.id = l.from_id
        WHERE l.to_id = ?
      `)
      .all(dossierId) as Record<string, unknown>[];
    return [
      ...outRows.map((r) => ({ dossier: this.mapDossier(r), relation: String(r.rel), direction: 'out' as const })),
      ...inRows.map((r) => ({ dossier: this.mapDossier(r), relation: String(r.rel), direction: 'in' as const })),
    ];
  }

  private mapDossier(row: Record<string, unknown>): DossierRecord {
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      parentId: row.parent_id === null || row.parent_id === undefined ? null : String(row.parent_id),
      workspacePaths: parseJsonArray<string>(row.workspace_paths_json),
      currentState: String(row.current_state ?? ''),
      metricLocks: parseJsonArray<MetricLock>(row.metric_locks_json),
      timeline: parseJsonArray<TimelineEntry>(row.timeline_json),
      openGaps: parseJsonArray<string>(row.open_gaps_json),
      aliases: parseJsonArray<string>(row.aliases_json),
      situationTriggers: parseJsonArray<string>(row.situation_triggers_json),
      updatedAt: String(row.updated_at),
      version: Number(row.version ?? 1),
      mirrorHash: row.mirror_hash === null || row.mirror_hash === undefined ? null : String(row.mirror_hash),
    };
  }

  // ---- Bio Items ----

  public addBioItem(content: string, nowIso: string): BioItemRecord {
    const id = `bio_${randomUUID().slice(0, 10)}`;
    this.db
      .prepare(`INSERT INTO bio_items (id, content, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)`)
      .run(id, content, nowIso, nowIso);
    return { id, content, status: 'active', createdAt: nowIso, updatedAt: nowIso };
  }

  public updateBioItem(idOrMatch: string, newContent: string, nowIso: string): BioItemRecord | null {
    const active = this.listActiveBioItems();
    const target =
      active.find((b) => b.id === idOrMatch) ??
      active.find((b) => b.content.toLowerCase().includes(idOrMatch.toLowerCase()));
    if (!target) return null;
    this.db
      .prepare(`UPDATE bio_items SET content = ?, updated_at = ? WHERE id = ?`)
      .run(newContent, nowIso, target.id);
    return { ...target, content: newContent, updatedAt: nowIso };
  }

  public deleteBioItem(id: string, nowIso: string): void {
    this.db.prepare(`UPDATE bio_items SET status = 'deleted', updated_at = ? WHERE id = ?`).run(nowIso, id);
  }

  public listActiveBioItems(): BioItemRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM bio_items WHERE status = 'active' ORDER BY updated_at DESC`)
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      content: String(r.content),
      status: String(r.status) as 'active' | 'deleted',
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  // ---- Seed Pool ----

  public addSeed(seed: { title: string; content: string; sourceRef?: string | null; createdAt: string }): SeedItemRecord {
    const id = `seed_${randomUUID().slice(0, 10)}`;
    const ftsTokens = tokenizeForFts(`${seed.title} ${seed.content}`);
    this.runInTransaction(() => {
      this.db
        .prepare(`
          INSERT INTO seed_pool (id, title, content, source_ref, created_at, fts_tokens)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(id, seed.title, seed.content, seed.sourceRef ?? null, seed.createdAt, ftsTokens);
      if (ftsTokens) {
        this.db.prepare('INSERT INTO seed_pool_fts (seed_id, fts_tokens) VALUES (?, ?)').run(id, ftsTokens);
      }
    });
    return { id, title: seed.title, content: seed.content, sourceRef: seed.sourceRef ?? null, createdAt: seed.createdAt };
  }

  public listSeeds(limit = 200): SeedItemRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM seed_pool ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      content: String(r.content),
      sourceRef: r.source_ref === null || r.source_ref === undefined ? null : String(r.source_ref),
      createdAt: String(r.created_at),
    }));
  }

  public deleteSeed(id: string): void {
    this.runInTransaction(() => {
      this.db.prepare('DELETE FROM seed_pool_fts WHERE seed_id = ?').run(id);
      this.db.prepare('DELETE FROM seed_pool WHERE id = ?').run(id);
    });
  }

  public searchSeedsFts(ftsQuery: string, limit = 10): Array<{ seed: SeedItemRecord; rank: number }> {
    if (!ftsQuery) return [];
    const rows = this.db
      .prepare(`
        SELECT s.*, bm25(seed_pool_fts) AS rank
        FROM seed_pool_fts
        JOIN seed_pool s ON s.id = seed_pool_fts.seed_id
        WHERE seed_pool_fts MATCH ?
        ORDER BY rank ASC
        LIMIT ?
      `)
      .all(ftsQuery, limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      seed: {
        id: String(r.id),
        title: String(r.title),
        content: String(r.content),
        sourceRef: r.source_ref === null || r.source_ref === undefined ? null : String(r.source_ref),
        createdAt: String(r.created_at),
      },
      rank: Number(r.rank ?? 0),
    }));
  }

  // ---- Tombstones ----

  public addTombstone(pattern: string, matchType: TombstoneMatchType, reason: string | null, nowIso: string): TombstoneRecord {
    const id = `tmb_${randomUUID().slice(0, 10)}`;
    this.db
      .prepare('INSERT INTO tombstones (id, pattern, match_type, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, pattern, matchType, reason, nowIso);
    return { id, pattern, matchType, reason, createdAt: nowIso };
  }

  public listTombstones(): TombstoneRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM tombstones ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      pattern: String(r.pattern),
      matchType: String(r.match_type) as TombstoneMatchType,
      reason: r.reason === null || r.reason === undefined ? null : String(r.reason),
      createdAt: String(r.created_at),
    }));
  }

  // ---- Meta KV & Usage ----

  public getMeta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM meta_kv WHERE key = ? LIMIT 1').get(key) as
      | { value: string }
      | undefined;
    return row ? row.value : null;
  }

  public setMeta(key: string, value: string, nowIso: string): void {
    this.db
      .prepare(`
        INSERT INTO meta_kv (key, value, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
      `)
      .run(key, value, nowIso);
  }

  public getUsageStats(): UsageStats {
    const raw = this.getMeta('usage_stats_json');
    if (!raw) {
      return {
        llmCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedInputTokens: 0,
        embeddingCalls: 0,
        embeddingTokens: 0,
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<UsageStats>;
      return {
        llmCalls: parsed.llmCalls ?? 0,
        inputTokens: parsed.inputTokens ?? 0,
        outputTokens: parsed.outputTokens ?? 0,
        cachedInputTokens: parsed.cachedInputTokens ?? 0,
        embeddingCalls: parsed.embeddingCalls ?? 0,
        embeddingTokens: parsed.embeddingTokens ?? 0,
      };
    } catch {
      return {
        llmCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        cachedInputTokens: 0,
        embeddingCalls: 0,
        embeddingTokens: 0,
      };
    }
  }

  public recordUsage(delta: Partial<UsageStats>, nowIso: string): UsageStats {
    const cur = this.getUsageStats();
    const next: UsageStats = {
      llmCalls: cur.llmCalls + (delta.llmCalls ?? 0),
      inputTokens: cur.inputTokens + (delta.inputTokens ?? 0),
      outputTokens: cur.outputTokens + (delta.outputTokens ?? 0),
      cachedInputTokens: cur.cachedInputTokens + (delta.cachedInputTokens ?? 0),
      embeddingCalls: cur.embeddingCalls + (delta.embeddingCalls ?? 0),
      embeddingTokens: cur.embeddingTokens + (delta.embeddingTokens ?? 0),
    };
    this.setMeta('usage_stats_json', JSON.stringify(next), nowIso);
    return next;
  }

  public getCounts(): {
    sessions: number;
    pendingDreamSessions: number;
    noiseSkippedSessions: number;
    rawTurns: number;
    memoryUnits: number;
    dossiers: number;
    bioItems: number;
    seeds: number;
    tombstones: number;
  } {
    const count = (sql: string): number => Number((this.db.prepare(sql).get() as { c: number }).c ?? 0);
    return {
      sessions: count('SELECT COUNT(*) AS c FROM sessions'),
      pendingDreamSessions: count('SELECT COUNT(*) AS c FROM sessions WHERE distilled_at IS NULL AND noise_skipped = 0'),
      noiseSkippedSessions: count('SELECT COUNT(*) AS c FROM sessions WHERE noise_skipped = 1'),
      rawTurns: count('SELECT COUNT(*) AS c FROM raw_turns'),
      memoryUnits: count(`SELECT COUNT(*) AS c FROM memory_units WHERE epistemic_status != 'retracted'`),
      dossiers: count('SELECT COUNT(*) AS c FROM dossiers'),
      bioItems: count(`SELECT COUNT(*) AS c FROM bio_items WHERE status = 'active'`),
      seeds: count('SELECT COUNT(*) AS c FROM seed_pool'),
      tombstones: count('SELECT COUNT(*) AS c FROM tombstones'),
    };
  }
}

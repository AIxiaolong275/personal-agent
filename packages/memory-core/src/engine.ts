import { MemoryDatabase, sha256Hex } from './storage/database.js';
import { MarkdownMirror } from './storage/markdown-mirror.js';
import { forgetByPattern, type ForgetReport } from './storage/tombstone.js';
import { NullEmbeddingProvider } from './retrieval/embedding.js';
import { assembleHotContext } from './hot-context/assembler.js';
import { runDreaming, type DreamReport } from './dreaming/consolidator.js';
import {
  handleMemoryBio,
  handleMemoryOpen,
  handleMemoryReadTurns,
  handleMemorySearch,
} from './tools/handlers.js';
import { importConversationFile, importConversationObject, type ImportReport } from './importers/json-importer.js';
import { importMarkdownArchive } from './importers/markdown-importer.js';
import type {
  EmbeddingProvider,
  LlmClient,
  MemoryEngineOptions,
  SessionSource,
  Speaker,
  ToolResult,
  UsageStats,
} from './types.js';

export class MemoryEngine {
  public readonly db: MemoryDatabase;
  public readonly mirror?: MarkdownMirror;
  public readonly embedding: EmbeddingProvider;
  private readonly llm?: LlmClient;
  private readonly dreamingLlm?: LlmClient;
  private readonly now: () => Date;
  private readonly options: MemoryEngineOptions;
  private readonly hotContextCache = new Map<string, string>();
  private invalidationListeners: Array<() => void> = [];

  constructor(options: MemoryEngineOptions) {
    this.options = options;
    this.db = new MemoryDatabase(options.dbPath);
    this.mirror = options.mirrorDir ? new MarkdownMirror(options.mirrorDir) : undefined;
    this.embedding = options.embedding ?? new NullEmbeddingProvider();
    this.llm = options.llm;
    this.dreamingLlm = options.dreamingLlm ?? options.llm;
    this.now = options.now ?? (() => new Date());
  }

  public close(): void {
    this.db.close();
  }

  public onHotContextInvalidated(cb: () => void): () => void {
    this.invalidationListeners.push(cb);
    return () => {
      this.invalidationListeners = this.invalidationListeners.filter((fn) => fn !== cb);
    };
  }

  public invalidateHotContextCache(sessionId?: string): void {
    if (sessionId) {
      this.hotContextCache.delete(sessionId);
    } else {
      this.hotContextCache.clear();
    }
    for (const cb of this.invalidationListeners) cb();
  }

  private getToolContext() {
    return {
      db: this.db,
      mirror: this.mirror,
      embedding: this.embedding,
      llm: this.llm,
      enableQueryDistill: this.options.enableQueryDistill ?? false,
      queryDistillThresholdChars: this.options.queryDistillThresholdChars ?? 4500,
      searchMaxChars: this.options.searchMaxChars ?? 3800,
      searchMaxResults: this.options.searchMaxResults ?? 24,
      now: this.now,
      onHotContextInvalidated: () => this.invalidateHotContextCache(),
    };
  }

  // ---- Turn Ingestion (0 LLM calls, append-only Layer 0) ----

  public recordTurn(input: {
    sessionId: string;
    sessionTitle?: string;
    source?: SessionSource;
    workspacePath?: string | null;
    speaker: Speaker;
    content: string;
    timestamp?: string;
  }): void {
    const text = input.content.trim();
    if (!text) return;
    const ts = input.timestamp ?? this.now().toISOString();
    const existing = this.db.getSession(input.sessionId);

    this.db.runInTransaction(() => {
      if (!existing) {
        this.db.upsertSession({
          id: input.sessionId,
          title: input.sessionTitle?.trim() || text.slice(0, 40),
          source: input.source ?? 'dsh',
          workspacePath: input.workspacePath ?? null,
          contentHash: sha256Hex(`live:${input.sessionId}`),
          createdAt: ts,
          updatedAt: ts,
        });
      } else {
        this.db.markSessionDirty(input.sessionId, ts);
      }

      const nextIdx = this.db.getNextTurnIndex(input.sessionId);
      this.db.appendRawTurn({
        sessionId: input.sessionId,
        turnIdx: nextIdx,
        speaker: input.speaker,
        content: text,
        timestamp: ts,
      });
    });
  }

  // ---- Hot Context (Prefix-cached per session) ----

  public getHotContext(options?: { sessionId?: string; workspacePath?: string }): string {
    const sid = options?.sessionId;
    if (sid && this.hotContextCache.has(sid)) {
      return this.hotContextCache.get(sid)!;
    }
    const assembled = assembleHotContext(this.db, this.now(), {
      workspacePath: options?.workspacePath,
      excludeSessionId: sid,
      coreProfileMaxChars: this.options.coreProfileMaxChars ?? 5500,
      recentWindowDays: this.options.recentWindowDays ?? 21,
      recentWindowMaxSessions: this.options.recentWindowMaxSessions ?? 40,
      recentWindowMaxChars: this.options.recentWindowMaxChars ?? 8000,
    });
    if (sid) this.hotContextCache.set(sid, assembled);
    return assembled;
  }

  // ---- 4 Minimal Tools ----

  public async memorySearch(args: { query: string; excludeSessionId?: string }, signal?: AbortSignal): Promise<ToolResult> {
    return handleMemorySearch(this.getToolContext(), args, signal);
  }

  public memoryOpen(args: { dossier_id: string; section?: 'all' | 'current' | 'metrics' | 'timeline' | 'gaps' }): ToolResult {
    return handleMemoryOpen(this.getToolContext(), args);
  }

  public memoryReadTurns(args: { session_id: string; start_turn: number; end_turn?: number }): ToolResult {
    return handleMemoryReadTurns(this.getToolContext(), args);
  }

  public memoryBio(args: { action: 'save' | 'update' | 'forget'; content: string; target?: string }): ToolResult {
    return handleMemoryBio(this.getToolContext(), args);
  }

  // ---- Offline Dreaming & Forgetting ----

  public async dream(options?: { maxSessions?: number; forceConsolidate?: boolean; signal?: AbortSignal }): Promise<DreamReport> {
    const report = await runDreaming({
      db: this.db,
      llm: this.dreamingLlm,
      embedding: this.embedding,
      mirror: this.mirror,
      now: this.now(),
      maxSessions: options?.maxSessions ?? 10,
      forceConsolidate: options?.forceConsolidate ?? false,
      signal: options?.signal,
    });
    this.invalidateHotContextCache();
    return report;
  }

  public forget(pattern: string, matchType: 'exact' | 'substring' | 'session_id' = 'substring', reason = 'user_explicit_forget'): ForgetReport {
    const report = forgetByPattern(this.db, pattern, matchType, reason, this.now().toISOString());
    this.mirror?.syncAll(this.db);
    this.invalidateHotContextCache();
    return report;
  }

  // ---- Importers & Status ----

  public importJsonFile(filePath: string, options?: { workspacePath?: string | null }): ImportReport {
    const report = importConversationFile(this.db, filePath, options);
    this.invalidateHotContextCache();
    return report;
  }

  public importMarkdownArchiveFile(filePath: string, options?: { title?: string; timestamp?: string; workspacePath?: string | null }): ImportReport {
    const report = importMarkdownArchive(this.db, filePath, options);
    this.invalidateHotContextCache();
    return report;
  }

  public importJsonObject(data: unknown, options?: { fallbackTitle?: string; workspacePath?: string | null }): ImportReport {
    const report = importConversationObject(this.db, data, options);
    this.invalidateHotContextCache();
    return report;
  }

  public getStatus(): {
    counts: ReturnType<MemoryDatabase['getCounts']>;
    usage: UsageStats;
    lastDreamAt: string | null;
    embeddingProvider: string;
  } {
    return {
      counts: this.db.getCounts(),
      usage: this.db.getUsageStats(),
      lastDreamAt: this.db.getMeta('last_dream_at'),
      embeddingProvider: this.embedding.id,
    };
  }
}

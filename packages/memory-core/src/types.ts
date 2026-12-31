export type Speaker = 'U' | 'A';

export type MemoryTag =
  | 'USER_FACT'
  | 'USER_CONSTRAINT'
  | 'USER_PREFERENCE'
  | 'USER_CORRECTION'
  | 'USER_PLAN'
  | 'PRIOR_ASSISTANT_OUTPUT';

export type EpistemicStatus =
  | 'user_explicit'
  | 'user_confirmed'
  | 'user_corrected'
  | 'assistant_unconfirmed'
  | 'plan_active'
  | 'plan_expired_unverified'
  | 'retracted';

export type SessionSource =
  | 'dsh'
  | 'codex'
  | 'claude_code'
  | 'mcp'
  | 'chatgpt_export'
  | 'deepseek_export'
  | 'manual';

export interface SessionRecord {
  id: string;
  title: string;
  source: SessionSource;
  workspacePath: string | null;
  contentHash: string;
  createdAt: string;
  updatedAt: string;
  distilledAt: string | null;
  noiseSkipped: boolean;
}

export interface RawTurnRecord {
  id: string;
  sessionId: string;
  turnIdx: number;
  speaker: Speaker;
  content: string;
  redacted: boolean;
  timestamp: string;
}

export interface MemoryUnitRecord {
  id: string;
  sessionId: string;
  turnRefs: number[];
  tag: MemoryTag;
  speaker: Speaker;
  epistemicStatus: EpistemicStatus;
  content: string;
  chatTime: string;
  eventTime: string | null;
  validUntil: string | null;
  dossierId: string | null;
  supersededBy: string | null;
  embedding: Float32Array | null;
  createdAt: string;
}

export interface MetricLock {
  metric: string;
  value: string;
  scope: string;
  denominator?: string;
  sourceRef?: string;
  lockedAt: string;
}

export interface TimelineEntry {
  date: string;
  event: string;
  reason?: string;
  kind?: 'milestone' | 'decision' | 'reversal' | 'outcome' | 'correction';
  sourceRef?: string;
}

export interface DossierRecord {
  id: string;
  slug: string;
  title: string;
  parentId: string | null;
  workspacePaths: string[];
  currentState: string;
  metricLocks: MetricLock[];
  timeline: TimelineEntry[];
  openGaps: string[];
  aliases: string[];
  situationTriggers: string[];
  updatedAt: string;
  version: number;
  mirrorHash: string | null;
}

export interface DossierLinkRecord {
  fromId: string;
  toId: string;
  relation: string;
  evidenceRef: string | null;
}

export interface BioItemRecord {
  id: string;
  content: string;
  status: 'active' | 'deleted';
  createdAt: string;
  updatedAt: string;
}

export interface SeedItemRecord {
  id: string;
  title: string;
  content: string;
  sourceRef: string | null;
  createdAt: string;
}

export type TombstoneMatchType = 'exact' | 'substring' | 'session_id';

export interface TombstoneRecord {
  id: string;
  pattern: string;
  matchType: TombstoneMatchType;
  reason: string | null;
  createdAt: string;
}

export interface UsageStats {
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  embeddingCalls: number;
  embeddingTokens: number;
}

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmGenerateRequest {
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  purpose?: string;
  jsonMode?: boolean;
  signal?: AbortSignal;
}

export interface LlmGenerateResponse {
  text: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  model?: string;
}

export interface LlmClient {
  generate(request: LlmGenerateRequest): Promise<LlmGenerateResponse>;
}

export interface EmbeddingProvider {
  readonly id: string;
  readonly dimensions: number;
  embed(texts: string[], signal?: AbortSignal): Promise<{ vectors: Float32Array[]; tokens: number }>;
}

export interface CandidateMemoryUnit {
  tag: MemoryTag;
  speaker: Speaker;
  epistemicStatus?: EpistemicStatus;
  turnRefs: number[];
  content: string;
  eventTime?: string | null;
  validUntil?: string | null;
  dossierHint?: string | null;
  userConfirmed?: boolean;
  replacesHint?: string | null;
}

export interface CandidateSeed {
  title: string;
  content: string;
  turnRefs: number[];
}

export interface ExtractionResult {
  worthy: boolean;
  skipReason?: string;
  units: CandidateMemoryUnit[];
  seeds: CandidateSeed[];
}

export interface DossierMergeOperation {
  action: 'upsert_dossier' | 'append_timeline' | 'lock_metric' | 'add_gap' | 'link_dossiers' | 'noop';
  dossierSlug?: string;
  title?: string;
  parentSlug?: string | null;
  currentState?: string;
  aliases?: string[];
  situationTriggers?: string[];
  workspacePaths?: string[];
  timelineEntry?: TimelineEntry;
  metricLock?: MetricLock;
  gap?: string;
  linkToSlug?: string;
  relation?: string;
  evidenceRef?: string;
}

export interface ConsolidationResult {
  operations: DossierMergeOperation[];
  coreProfile?: string;
  situationPlaybook?: string;
}

export interface MemoryEngineOptions {
  dbPath: string;
  mirrorDir?: string;
  llm?: LlmClient;
  dreamingLlm?: LlmClient;
  embedding?: EmbeddingProvider;
  enableQueryDistill?: boolean;
  queryDistillThresholdChars?: number;
  recentWindowDays?: number;
  recentWindowMaxChars?: number;
  recentWindowMaxSessions?: number;
  coreProfileMaxChars?: number;
  searchMaxChars?: number;
  searchMaxResults?: number;
  now?: () => Date;
}

export interface ToolResult {
  text: string;
  truncated?: boolean;
  meta?: Record<string, unknown>;
}

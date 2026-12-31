import { containsTombstone } from '../storage/tombstone.js';
import { bigramJaccard } from '../retrieval/tokenizer.js';
import type {
  CandidateMemoryUnit,
  EpistemicStatus,
  MemoryTag,
  MemoryUnitRecord,
  RawTurnRecord,
  Speaker,
  TombstoneRecord,
} from '../types.js';

const VALID_TAGS = new Set<MemoryTag>([
  'USER_FACT',
  'USER_CONSTRAINT',
  'USER_PREFERENCE',
  'USER_CORRECTION',
  'USER_PLAN',
  'PRIOR_ASSISTANT_OUTPUT',
]);

export interface GuardedUnit {
  tag: MemoryTag;
  speaker: Speaker;
  epistemicStatus: EpistemicStatus;
  turnRefs: number[];
  content: string;
  chatTime: string;
  eventTime: string | null;
  validUntil: string | null;
  dossierHint: string | null;
  replacesHint: string | null;
  downgraded: boolean;
  downgradeReason?: string;
}

export interface GuardReject {
  candidate: CandidateMemoryUnit;
  reason: string;
}

function normalizeIsoDateOrNull(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T23:59:59Z`;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

/**
 * Deterministic hard guardrail applied to every LLM-extracted memory unit.
 * Prevents:
 * 1. Hallucinated turn references (drops units without valid existing turn_idx).
 * 2. Tombstone resurrection (drops units matching any active tombstone).
 * 3. U/A role-tag laundering (assistant-only output without user confirmation
 *    is ALWAYS forced to PRIOR_ASSISTANT_OUTPUT + assistant_unconfirmed).
 * 4. Duplicate spam (Jaccard >= 0.82 against existing or already-accepted units).
 */
export function guardCandidateUnits(
  candidates: CandidateMemoryUnit[],
  turns: RawTurnRecord[],
  existingUnits: MemoryUnitRecord[],
  tombstones: TombstoneRecord[],
  sessionId: string,
  nowIso: string,
): { accepted: GuardedUnit[]; rejected: GuardReject[] } {
  const turnMap = new Map<number, RawTurnRecord>();
  for (const t of turns) {
    if (!t.redacted) turnMap.set(t.turnIdx, t);
  }

  const accepted: GuardedUnit[] = [];
  const rejected: GuardReject[] = [];

  for (const candidate of candidates) {
    const content = (candidate.content ?? '').trim();
    if (content.length < 4 || content.length > 600) {
      rejected.push({ candidate, reason: 'invalid_content_length' });
      continue;
    }

    // 1. Tombstone hard block
    if (containsTombstone(content, tombstones, sessionId)) {
      rejected.push({ candidate, reason: 'matched_tombstone' });
      continue;
    }

    // 2. Anchor existence verification
    const validRefs = [...new Set((candidate.turnRefs ?? []).filter((idx) => turnMap.has(idx)))].sort((a, b) => a - b);
    if (validRefs.length === 0) {
      rejected.push({ candidate, reason: 'missing_valid_turn_ref' });
      continue;
    }

    const refTurns = validRefs.map((idx) => turnMap.get(idx)!);
    const hasUserTurn = refTurns.some((t) => t.speaker === 'U');
    const latestTurn = refTurns[refTurns.length - 1]!;
    const chatTime = latestTurn.timestamp;

    // 3. Deterministic U/A role & epistemic lock
    let tag: MemoryTag = VALID_TAGS.has(candidate.tag) ? candidate.tag : 'PRIOR_ASSISTANT_OUTPUT';
    let speaker: Speaker = candidate.speaker === 'U' ? 'U' : 'A';
    let epistemicStatus: EpistemicStatus;
    let downgraded = false;
    let downgradeReason: string | undefined;

    if (!hasUserTurn) {
      // Pure assistant turn(s) with no user turn anchor -> NEVER allow user fact/constraint/correction
      if (tag !== 'PRIOR_ASSISTANT_OUTPUT' || speaker !== 'A') {
        downgraded = true;
        downgradeReason = 'assistant_only_turn_forced_to_prior_assistant_output';
      }
      tag = 'PRIOR_ASSISTANT_OUTPUT';
      speaker = 'A';
      epistemicStatus = 'assistant_unconfirmed';
    } else if (tag === 'PRIOR_ASSISTANT_OUTPUT') {
      speaker = 'A';
      epistemicStatus = candidate.userConfirmed ? 'user_confirmed' : 'assistant_unconfirmed';
    } else if (tag === 'USER_PLAN') {
      speaker = 'U';
      const validUntil = normalizeIsoDateOrNull(candidate.validUntil);
      epistemicStatus = validUntil && validUntil < nowIso ? 'plan_expired_unverified' : 'plan_active';
    } else if (tag === 'USER_CORRECTION') {
      speaker = 'U';
      epistemicStatus = 'user_corrected';
    } else if (speaker === 'A' && !candidate.userConfirmed) {
      // Even if a user turn is nearby, unconfirmed assistant interpretation is locked out of USER_* tags
      tag = 'PRIOR_ASSISTANT_OUTPUT';
      epistemicStatus = 'assistant_unconfirmed';
      downgraded = true;
      downgradeReason = 'unconfirmed_assistant_interpretation_downgraded';
    } else {
      speaker = hasUserTurn && candidate.speaker === 'U' ? 'U' : 'A';
      epistemicStatus = speaker === 'U' ? 'user_explicit' : 'user_confirmed';
    }

    // 4. Duplicate check against existing units and accepted batch (same tag family)
    const isDuplicate =
      existingUnits.some(
        (u) => u.tag === tag && u.epistemicStatus !== 'retracted' && bigramJaccard(u.content, content) >= 0.85,
      ) ||
      accepted.some((u) => u.tag === tag && bigramJaccard(u.content, content) >= 0.85);

    if (isDuplicate) {
      rejected.push({ candidate, reason: 'duplicate' });
      continue;
    }

    accepted.push({
      tag,
      speaker,
      epistemicStatus,
      turnRefs: validRefs,
      content,
      chatTime,
      eventTime: normalizeIsoDateOrNull(candidate.eventTime) ?? (candidate.eventTime?.trim() || null),
      validUntil: normalizeIsoDateOrNull(candidate.validUntil),
      dossierHint: candidate.dossierHint?.trim() || null,
      replacesHint: candidate.replacesHint?.trim() || null,
      downgraded,
      ...(downgradeReason ? { downgradeReason } : {}),
    });
  }

  return { accepted, rejected };
}

const CJK_RUN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const ASCII_TOKEN_RE = /[a-z0-9][a-z0-9._+-]*/gi;

const STOP_SINGLE_CHARS = new Set([
  '的', '了', '在', '是', '我', '你', '他', '她', '它', '们', '这', '那',
  '有', '和', '就', '不', '人', '都', '一', '个', '上', '也', '很', '到',
  '说', '要', '去', '会', '着', '没', '看', '好', '把', '还', '能', '对',
  '为', '吗', '呢', '吧', '啊', '哦', '嗯', '哈', '嘛', '呗', '啥', '么',
]);

const STOP_ASCII = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had',
  'her', 'was', 'one', 'our', 'out', 'has', 'have', 'this', 'that', 'with',
  'from', 'they', 'been', 'will', 'what', 'when', 'where', 'which', 'about',
  'into', 'just', 'your', 'some', 'than', 'then', 'them', 'very',
]);

export interface TokenizeOptions {
  /** Include single CJK chars (helpful for indexing short queries, noisy if always in query). */
  includeSingleChars?: boolean;
  maxTokens?: number;
}

/**
 * Deterministic pure-JS tokenizer for SQLite FTS5 (`unicode61`).
 * Emits CJK bigrams + trigrams (+ optional non-stopword single chars) and normalized ASCII/number tokens.
 */
export function tokenizeForFts(text: string, options: TokenizeOptions = {}): string {
  const { includeSingleChars = true, maxTokens = 4000 } = options;
  if (!text) return '';

  const tokens: string[] = [];
  const seen = new Set<string>();

  const push = (tok: string): void => {
    if (!tok || tokens.length >= maxTokens) return;
    if (seen.has(tok)) return;
    seen.add(tok);
    tokens.push(tok);
  };

  // Extract ASCII / numeric identifiers (e.g. s7, 235, 32, dsh-mneme, v0.4.0)
  for (const m of text.matchAll(ASCII_TOKEN_RE)) {
    const raw = m[0].toLowerCase().replace(/^[._+-]+|[._+-]+$/g, '');
    if (!raw || raw.length === 1 && !/[0-9]/.test(raw)) continue;
    if (STOP_ASCII.has(raw)) continue;
    push(raw);
    // Also split dotted/dashed identifiers so "dsh-mneme" matches "mneme"
    if (/[-._+]/.test(raw)) {
      for (const part of raw.split(/[-._+]+/)) {
        if (part.length >= 2 && !STOP_ASCII.has(part)) push(part);
      }
    }
    // Extract embedded numbers like "235" from "no235"
    for (const num of raw.matchAll(/\d+/g)) {
      if (num[0].length >= 1) push(num[0]);
    }
  }

  // Extract CJK n-grams
  for (const m of text.matchAll(CJK_RUN_RE)) {
    const run = m[0];
    const len = run.length;
    if (len === 1) {
      if (!STOP_SINGLE_CHARS.has(run)) push(run);
      continue;
    }
    // Prefer 2-grams and 3-grams for precision on Chinese phrases
    for (let i = 0; i <= len - 2; i++) {
      push(run.slice(i, i + 2));
      if (tokens.length >= maxTokens) return tokens.join(' ');
    }
    for (let i = 0; i <= len - 3; i++) {
      push(run.slice(i, i + 3));
      if (tokens.length >= maxTokens) return tokens.join(' ');
    }
    if (includeSingleChars && len <= 12) {
      for (let i = 0; i < len; i++) {
        const ch = run[i];
        if (ch && !STOP_SINGLE_CHARS.has(ch)) push(ch);
      }
    }
  }

  return tokens.join(' ');
}

/**
 * Extract meaningful literal phrases/keywords from a query for exact-substring boosting.
 */
export function extractLiteralTerms(query: string): string[] {
  const terms: string[] = [];
  const seen = new Set<string>();
  const push = (t: string): void => {
    const clean = t.trim().toLowerCase();
    if (clean.length < 2 || seen.has(clean)) return;
    if (STOP_ASCII.has(clean)) return;
    seen.add(clean);
    terms.push(clean);
  };

  for (const m of query.matchAll(ASCII_TOKEN_RE)) {
    push(m[0]);
  }
  for (const m of query.matchAll(CJK_RUN_RE)) {
    const run = m[0];
    if (run.length <= 6) {
      push(run);
    } else {
      for (let i = 0; i <= run.length - 2; i += 2) {
        push(run.slice(i, Math.min(i + 4, run.length)));
      }
    }
  }
  return terms.slice(0, 20);
}

/**
 * Build a safe SQLite FTS5 MATCH query string using quoted OR tokens.
 * Returns empty string if query has no searchable tokens.
 */
export function buildFtsQuery(query: string, maxTerms = 24): string {
  const raw = tokenizeForFts(query, { includeSingleChars: false, maxTokens: 200 });
  let parts = raw ? raw.split(' ').filter(Boolean) : [];
  if (parts.length === 0) {
    const fallback = tokenizeForFts(query, { includeSingleChars: true, maxTokens: 50 });
    parts = fallback ? fallback.split(' ').filter(Boolean) : [];
  }
  if (parts.length === 0) return '';

  // Prioritize longer tokens (3-grams, identifiers) and numbers
  parts.sort((a, b) => {
    const aScore = (/\d/.test(a) ? 2 : 0) + a.length;
    const bScore = (/\d/.test(b) ? 2 : 0) + b.length;
    return bScore - aScore;
  });

  const selected = parts.slice(0, maxTerms);
  return selected.map((tok) => `"${tok.replace(/"/g, '""')}"`).join(' OR ');
}

/**
 * Normalized character-bigram Jaccard similarity for lightweight deduplication.
 */
export function bigramJaccard(a: string, b: string): number {
  const norm = (s: string): Set<string> => {
    const clean = s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
    const set = new Set<string>();
    if (clean.length === 0) return set;
    if (clean.length === 1) {
      set.add(clean);
      return set;
    }
    for (let i = 0; i < clean.length - 1; i++) {
      set.add(clean.slice(i, i + 2));
    }
    return set;
  };
  const sa = norm(a);
  const sb = norm(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let intersect = 0;
  for (const x of sa) {
    if (sb.has(x)) intersect++;
  }
  const union = sa.size + sb.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

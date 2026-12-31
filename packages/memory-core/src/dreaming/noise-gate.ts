import type { RawTurnRecord } from '../types.js';

export interface NoiseGateResult {
  pass: boolean;
  score: number;
  reason: string;
}

const NOISE_PATTERNS: RegExp[] = [
  /安装.{0,6}插件|装.{0,4}插件|卸载.{0,6}插件/g,
  /npm\s+(install|i|run|test)|pnpm\s+(add|install|run)|pip\s+install|cargo\s+build/gi,
  /node_modules|package\.json|cordis\.patch\.yml|git\s+clone/gi,
  /Traceback\s+\(most recent call last\)|SyntaxError|TypeError|EPERM|ENOENT|exit code [1-9]/gi,
  /报错|出错了|怎么下载|下载链接|怎么安装|帮我查一下这个命令/g,
  /https?:\/\/github\.com\/[^\s]+/gi,
];

const SIGNAL_PATTERNS: RegExp[] = [
  /记住|以后|必须|不要|禁止|原则|偏好|习惯|纠正|搞错了|说错了|不对|不是这样的|重申/g,
  /决定|定下来|采用|放弃|退出|暂停|止损|签约|成单|未成单|没通过|未晋级|获奖|二等奖|一等奖|奖金/g,
  /预算|报价|成交|成本|工期|截止|目标|计划|复习|中考|比赛|黑客松|项目|公司|合作|团队/g,
  /召回率|准确率|口径|分母|实验|验证|基线|结论|反思|教训|复盘|迁移/g,
];

function countMatches(text: string, patterns: RegExp[]): number {
  let total = 0;
  for (const re of patterns) {
    const cloned = new RegExp(re.source, re.flags);
    const matches = text.match(cloned);
    if (matches) total += matches.length;
  }
  return total;
}

/**
 * 0-LLM deterministic noise & salience gate.
 * Filters out ephemeral setup/install/debug/small-talk sessions before spending any Dreaming tokens.
 */
export function evaluateNoiseGate(turns: RawTurnRecord[]): NoiseGateResult {
  const usable = turns.filter((t) => !t.redacted && t.content.trim().length > 0);
  const userTurns = usable.filter((t) => t.speaker === 'U');

  if (userTurns.length === 0) {
    return { pass: false, score: 0, reason: 'no_user_turns' };
  }

  const userText = userTurns.map((t) => t.content).join('\n');
  const allText = usable.map((t) => t.content).join('\n');
  const userChars = userText.replace(/\s+/g, '').length;

  const signalHits = countMatches(userText, SIGNAL_PATTERNS);
  const noiseHits = countMatches(allText, NOISE_PATTERNS);

  // Explicit durable statement from user always passes even if short
  const hasExplicitMemoryCue = /记住|以后(?:都|只|不要|优先)|决定|纠正|搞错了|说错了|放弃|退出|获奖|二等奖|一等奖/.test(
    userText,
  );
  if (hasExplicitMemoryCue) {
    return {
      pass: true,
      score: Math.min(1, 0.75 + signalHits * 0.05),
      reason: 'explicit_durable_cue',
    };
  }

  // Ultra-short trivial chat with no signal keywords -> skip
  if (userTurns.length < 2 && userChars < 30 && signalHits === 0) {
    return { pass: false, score: 0.05, reason: 'too_short_trivial' };
  }

  // Heavy plugin-install / debugging noise without durable user decisions -> skip
  if (noiseHits >= 3 && signalHits <= 1 && userChars < 1200) {
    return {
      pass: false,
      score: Math.max(0.05, 0.25 - noiseHits * 0.03),
      reason: 'setup_or_debug_noise',
    };
  }

  // Compute salience score
  let score = 0;
  score += Math.min(0.4, userChars / 400);
  score += Math.min(0.5, signalHits * 0.12);
  score -= Math.min(0.45, noiseHits * 0.08);
  score = Math.max(0, Math.min(1, Number(score.toFixed(3))));

  if (score < 0.3) {
    return { pass: false, score, reason: 'low_salience_score' };
  }

  return { pass: true, score, reason: 'salient_conversation' };
}

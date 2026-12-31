import type { UsageStats } from '@pa/memory-core';
import {
  convertCurrency,
  extractTripleFromCostEntry,
  getCostPlanLabel,
  inferCostPlanKey,
  lookupPriceInCostMeter,
  type CostMeterSnapshot,
} from './cost-meter-reader.js';

export type BillingMode = 'auto' | 'official_cny' | 'plan_quota';
export type PriceTier = 'auto' | 'off_peak' | 'peak';

export interface BillingPrefs {
  billingMode: BillingMode;
  priceTier: PriceTier;
  planName: string;
  planMonthlyCredits: number;
  customInputCnyPerM: number;
  customCacheHitCnyPerM: number;
  customOutputCnyPerM: number;
  customInputCreditsPerM: number;
  customCacheHitCreditsPerM: number;
  customOutputCreditsPerM: number;
}

export interface OfficialRateCny {
  offPeak: { cacheMiss: number; cacheHit: number; output: number };
  peak: { cacheMiss: number; cacheHit: number; output: number };
  label: string;
  currency: string;
}

export interface PlanCreditRate {
  input: number;
  cachedInput: number;
  output: number;
  label: string;
}

export interface UsageEstimate {
  requestedMode: BillingMode;
  effectiveMode: 'official_api' | 'plan_quota';
  priceTier: PriceTier;
  effectiveTier: 'off_peak' | 'peak';
  costSource: 'dsh-cost-meter' | 'custom_override' | 'builtin_fallback';
  costMeterInstalled: boolean;
  providerId: string;
  modelId: string;
  currency: string;
  symbol: string;
  rateLabel: string;
  llmCalls: number;
  inputTokens: number;
  cacheMissTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  cacheHitRatePct: number;
  embeddingCalls: number;
  embeddingTokens: number;
  estimatedOffPeak: number;
  estimatedPeak: number;
  estimatedActive: number;
  estimatedCredits: number;
  planName: string;
  planMonthlyCredits: number;
  planSharePct: number;
  appliedRates: { cacheMiss: number; cacheHit: number; output: number };
  appliedRatesCredits: { input: number; cachedInput: number; output: number };
  note: string;
}

/**
 * Multi-vendor built-in fallback pricing (CNY / 1M tokens),
 * used only when dsh-cost-meter is not installed or lacks the model.
 */
export const BUILTIN_OFFICIAL_RATES_CNY: Record<string, OfficialRateCny> = {
  'deepseek-v4.1-flash': {
    offPeak: { cacheMiss: 1.0, cacheHit: 0.02, output: 4.0 },
    peak: { cacheMiss: 2.0, cacheHit: 0.04, output: 8.0 },
    label: 'DeepSeek V4.1 Flash（官方参考价）',
    currency: 'CNY',
  },
  'deepseek-v4-flash': {
    offPeak: { cacheMiss: 1.0, cacheHit: 0.02, output: 2.0 },
    peak: { cacheMiss: 2.0, cacheHit: 0.04, output: 4.0 },
    label: 'DeepSeek V4 Flash（官方参考价）',
    currency: 'CNY',
  },
  'deepseek-v4-pro': {
    offPeak: { cacheMiss: 3.0, cacheHit: 0.025, output: 6.0 },
    peak: { cacheMiss: 6.0, cacheHit: 0.05, output: 12.0 },
    label: 'DeepSeek V4 Pro（官方参考价）',
    currency: 'CNY',
  },
  'qwen4-max': {
    offPeak: { cacheMiss: 1.5, cacheHit: 0.075, output: 4.5 },
    peak: { cacheMiss: 1.5, cacheHit: 0.075, output: 4.5 },
    label: 'Qwen4 Max（官方参考价）',
    currency: 'CNY',
  },
  'qwen3.7-plus': {
    offPeak: { cacheMiss: 0.8, cacheHit: 0.08, output: 2.0 },
    peak: { cacheMiss: 0.8, cacheHit: 0.08, output: 2.0 },
    label: 'Qwen3.7 Plus（官方参考价）',
    currency: 'CNY',
  },
  'glm-5.2': {
    offPeak: { cacheMiss: 4.0, cacheHit: 0.5, output: 12.0 },
    peak: { cacheMiss: 4.0, cacheHit: 0.5, output: 12.0 },
    label: 'GLM-5.2（官方参考价）',
    currency: 'CNY',
  },
  'kimi-k2.7-code': {
    offPeak: { cacheMiss: 4.0, cacheHit: 0.4, output: 16.0 },
    peak: { cacheMiss: 4.0, cacheHit: 0.4, output: 16.0 },
    label: 'Kimi K2.7 Code（官方参考价）',
    currency: 'CNY',
  },
  'minimax-m4-highspeed': {
    offPeak: { cacheMiss: 10.0, cacheHit: 0.6, output: 40.0 },
    peak: { cacheMiss: 10.0, cacheHit: 0.6, output: 40.0 },
    label: 'MiniMax M4 Highspeed（官方参考价）',
    currency: 'CNY',
  },
};

export const BUILTIN_PLAN_CREDIT_RATES: Record<string, PlanCreditRate> = {
  'deepseek-v4.1-flash': { input: 3, cachedInput: 0.3, output: 12, label: 'DeepSeek V4.1 Flash' },
  'deepseek-v4-flash': { input: 3, cachedInput: 0.3, output: 12, label: 'DeepSeek V4 Flash' },
  'deepseek-v4-pro': { input: 45, cachedInput: 4.5, output: 90, label: 'DeepSeek V4 Pro' },
  'qwen4-max': { input: 60, cachedInput: 6, output: 60, label: 'Qwen4 Max' },
  'qwen3.7-max': { input: 60, cachedInput: 6, output: 60, label: 'Qwen3.7 Max' },
  'qwen3.7-plus': { input: 15, cachedInput: 1.5, output: 60, label: 'Qwen3.7 Plus' },
  'qwen3.6-flash': { input: 3, cachedInput: 0.3, output: 12, label: 'Qwen3.6 Flash' },
  'glm-5.2': { input: 45, cachedInput: 4.5, output: 120, label: 'GLM-5.2' },
  'kimi-k2.7-code': { input: 30, cachedInput: 3, output: 60, label: 'Kimi K2.7 Code' },
  'kimi-k2.6': { input: 30, cachedInput: 3, output: 60, label: 'Kimi K2.6' },
  'minimax-m2.5': { input: 30, cachedInput: 3, output: 60, label: 'MiniMax M2.5' },
};

const FALLBACK_OFFICIAL: OfficialRateCny = {
  offPeak: { cacheMiss: 1.0, cacheHit: 0.02, output: 4.0 },
  peak: { cacheMiss: 2.0, cacheHit: 0.04, output: 8.0 },
  label: '通用官方参考价（DeepSeek V4.1 Flash 档）',
  currency: 'CNY',
};

const FALLBACK_CREDIT: PlanCreditRate = {
  input: 3,
  cachedInput: 0.3,
  output: 12,
  label: '通用 Credits 参考系数',
};

export function isUtcPeakWindow(now: Date = new Date(), windows: Array<{ start: number; end: number }> = [{ start: 1, end: 4 }, { start: 6, end: 10 }]): boolean {
  const bjt = new Date(now.getTime() + 8 * 3600_000);
  const bjtDay = bjt.getUTCDay();
  if (bjtDay === 0 || bjtDay === 6) return false;
  const utcHour = now.getUTCHours();
  return windows.some((w) => utcHour >= w.start && utcHour < w.end);
}

function normalizeModelKey(modelId: string): string {
  const m = (modelId || '').trim().toLowerCase();
  if (!m) return 'deepseek-v4.1-flash';
  if (Object.hasOwn(BUILTIN_OFFICIAL_RATES_CNY, m)) return m;
  if (m.includes('v4.1-flash') || m.includes('v4-1-flash')) return 'deepseek-v4.1-flash';
  if (m.includes('v4-flash') || (m.includes('deepseek') && m.includes('flash'))) return 'deepseek-v4-flash';
  if (m.includes('v4-pro') || (m.includes('deepseek') && m.includes('pro'))) return 'deepseek-v4-pro';
  if (m.includes('qwen4-max') || m.includes('qwen3.7-max')) return 'qwen4-max';
  if (m.includes('qwen3.7-plus') || m.includes('qwen-plus')) return 'qwen3.7-plus';
  if (m.includes('glm-5')) return 'glm-5.2';
  if (m.includes('kimi-k2.7')) return 'kimi-k2.7-code';
  if (m.includes('minimax-m4')) return 'minimax-m4-highspeed';
  return m;
}

function round4(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(4));
}

export interface EstimateContextOptions {
  providerId?: string;
  modelId?: string;
  costMeter?: CostMeterSnapshot | null;
  now?: Date;
}

export function estimateMemoryUsage(
  usage: UsageStats,
  modelIdOrOpts: string | EstimateContextOptions,
  prefs: BillingPrefs,
  nowFallback: Date = new Date(),
): UsageEstimate {
  const opts: EstimateContextOptions =
    typeof modelIdOrOpts === 'string'
      ? { modelId: modelIdOrOpts, providerId: '', costMeter: null, now: nowFallback }
      : modelIdOrOpts;
  const now = opts.now ?? nowFallback;
  const providerId = (opts.providerId ?? '').trim();
  const modelId = (opts.modelId ?? '').trim() || 'deepseek-v4.1-flash';
  const cm = opts.costMeter ?? null;

  const planKey = inferCostPlanKey(providerId);
  const cmPlanEntry = cm && planKey ? cm.codingPlans[planKey] : undefined;
  const cmPlanClass = cm && planKey ? cm.planBillingProviders[planKey] : undefined;
  const providerIsPlanInCostMeter = Boolean(
    cm && (cmPlanEntry?.enabled === true || cmPlanClass === 'plan'),
  );

  // Determine effective billing mode
  const effectiveMode: 'official_api' | 'plan_quota' =
    prefs.billingMode === 'plan_quota'
      ? 'plan_quota'
      : prefs.billingMode === 'official_cny'
        ? 'official_api'
        : providerIsPlanInCostMeter
          ? 'plan_quota'
          : 'official_api';

  // Peak window check aligned with dsh-cost-meter
  const peakWindows = cm?.peakWindows ?? [{ start: 1, end: 4 }, { start: 6, end: 10 }];
  const peakEnabled = cm ? cm.peakEnabled : true;
  const effectiveTier: 'off_peak' | 'peak' =
    prefs.priceTier === 'peak'
      ? 'peak'
      : prefs.priceTier === 'off_peak'
        ? 'off_peak'
        : peakEnabled && isUtcPeakWindow(now, peakWindows)
          ? 'peak'
          : 'off_peak';

  const targetCurrency = cm?.currency ?? 'CNY';
  const symbol = cm?.symbol ?? '¥';
  const fxRates = cm?.fxRates ?? { USD: 1, CNY: 7.0 };
  const key = normalizeModelKey(modelId);

  // Resolve official rates: custom override > dsh-cost-meter > built-in multi-vendor fallback
  const hasCustomMoney =
    prefs.customInputCnyPerM > 0 || prefs.customCacheHitCnyPerM > 0 || prefs.customOutputCnyPerM > 0;
  let offPeak = FALLBACK_OFFICIAL.offPeak;
  let peak = FALLBACK_OFFICIAL.peak;
  let rateLabel = '';
  let costSource: UsageEstimate['costSource'] = 'builtin_fallback';

  if (hasCustomMoney) {
    offPeak = {
      cacheMiss: Math.max(0, prefs.customInputCnyPerM),
      cacheHit: Math.max(0, prefs.customCacheHitCnyPerM),
      output: Math.max(0, prefs.customOutputCnyPerM),
    };
    peak = offPeak;
    rateLabel = '自定义单价';
    costSource = 'custom_override';
  } else {
    const cmHit = cm ? lookupPriceInCostMeter(cm, providerId, modelId) : null;
    const cmOff = cmHit ? extractTripleFromCostEntry(cmHit.entry, 'off_peak') : null;
    const cmPeak = cmHit ? extractTripleFromCostEntry(cmHit.entry, 'peak') : null;
    if (cmHit && cmOff && cmPeak) {
      offPeak = {
        cacheMiss: convertCurrency(cmOff.cacheMiss, cmHit.currency, targetCurrency, fxRates),
        cacheHit: convertCurrency(cmOff.cacheHit, cmHit.currency, targetCurrency, fxRates),
        output: convertCurrency(cmOff.output, cmHit.currency, targetCurrency, fxRates),
      };
      peak = {
        cacheMiss: convertCurrency(cmPeak.cacheMiss, cmHit.currency, targetCurrency, fxRates),
        cacheHit: convertCurrency(cmPeak.cacheHit, cmHit.currency, targetCurrency, fxRates),
        output: convertCurrency(cmPeak.output, cmHit.currency, targetCurrency, fxRates),
      };
      rateLabel = `${modelId} · ${cmHit.source}（${effectiveTier === 'peak' ? '峰价' : '谷价'}）`;
      costSource = 'dsh-cost-meter';
    } else {
      const builtin = BUILTIN_OFFICIAL_RATES_CNY[key] ?? FALLBACK_OFFICIAL;
      offPeak = {
        cacheMiss: convertCurrency(builtin.offPeak.cacheMiss, builtin.currency, targetCurrency, fxRates),
        cacheHit: convertCurrency(builtin.offPeak.cacheHit, builtin.currency, targetCurrency, fxRates),
        output: convertCurrency(builtin.offPeak.output, builtin.currency, targetCurrency, fxRates),
      };
      peak = {
        cacheMiss: convertCurrency(builtin.peak.cacheMiss, builtin.currency, targetCurrency, fxRates),
        cacheHit: convertCurrency(builtin.peak.cacheHit, builtin.currency, targetCurrency, fxRates),
        output: convertCurrency(builtin.peak.output, builtin.currency, targetCurrency, fxRates),
      };
      rateLabel = `${builtin.label} · ${effectiveTier === 'peak' ? '峰价' : '谷价'}`;
      costSource = 'builtin_fallback';
    }
  }

  // Resolve credit rates (generic across plans, reading dsh-cost-meter overrides first)
  const hasCustomCredits =
    prefs.customInputCreditsPerM > 0 ||
    prefs.customCacheHitCreditsPerM > 0 ||
    prefs.customOutputCreditsPerM > 0;
  const cmCustomCredit =
    cmPlanEntry?.rates && (cmPlanEntry.rates[modelId] || cmPlanEntry.rates[key]);
  const builtinCredit = BUILTIN_PLAN_CREDIT_RATES[key] ?? FALLBACK_CREDIT;
  const creditRates = hasCustomCredits
    ? {
        input: Math.max(0, prefs.customInputCreditsPerM),
        cachedInput: Math.max(0, prefs.customCacheHitCreditsPerM),
        output: Math.max(0, prefs.customOutputCreditsPerM),
      }
    : cmCustomCredit && typeof cmCustomCredit === 'object'
      ? {
          input: Number(cmCustomCredit.input ?? builtinCredit.input),
          cachedInput: Number(cmCustomCredit.cachedInput ?? builtinCredit.cachedInput),
          output: Number(cmCustomCredit.output ?? builtinCredit.output),
        }
      : {
          input: builtinCredit.input,
          cachedInput: builtinCredit.cachedInput,
          output: builtinCredit.output,
        };

  const resolvedPlanName =
    prefs.planName.trim() ||
    (providerIsPlanInCostMeter ? getCostPlanLabel(planKey) : providerId ? `${getCostPlanLabel(planKey)}` : '通用套餐');
  const resolvedMonthlyCredits =
    prefs.planMonthlyCredits > 0 ? prefs.planMonthlyCredits : cmPlanEntry?.planCredits ?? 0;

  if (effectiveMode === 'plan_quota') {
    rateLabel = `${resolvedPlanName} · ${modelId}（${cm ? '联动 dsh-cost-meter' : '内置参考系数'}）`;
  }

  const inputTokens = Math.max(0, usage.inputTokens ?? 0);
  const cachedInputTokens = Math.min(inputTokens, Math.max(0, usage.cachedInputTokens ?? 0));
  const cacheMissTokens = Math.max(0, inputTokens - cachedInputTokens);
  const outputTokens = Math.max(0, usage.outputTokens ?? 0);
  const cacheHitRatePct = inputTokens > 0 ? Number(((cachedInputTokens / inputTokens) * 100).toFixed(1)) : 0;

  const calc = (rMiss: number, rHit: number, rOut: number) =>
    (cacheMissTokens * rMiss + cachedInputTokens * rHit + outputTokens * rOut) / 1_000_000;

  const estimatedOffPeak = round4(calc(offPeak.cacheMiss, offPeak.cacheHit, offPeak.output));
  const estimatedPeak = round4(calc(peak.cacheMiss, peak.cacheHit, peak.output));
  const estimatedActive = effectiveTier === 'peak' ? estimatedPeak : estimatedOffPeak;
  const estimatedCredits = round4(calc(creditRates.input, creditRates.cachedInput, creditRates.output));
  const planSharePct =
    resolvedMonthlyCredits > 0 ? Number(((estimatedCredits / resolvedMonthlyCredits) * 100).toFixed(2)) : 0;

  return {
    requestedMode: prefs.billingMode,
    effectiveMode,
    priceTier: prefs.priceTier,
    effectiveTier,
    costSource,
    costMeterInstalled: Boolean(cm),
    providerId,
    modelId,
    currency: targetCurrency,
    symbol,
    rateLabel,
    llmCalls: usage.llmCalls ?? 0,
    inputTokens,
    cacheMissTokens,
    cachedInputTokens,
    outputTokens,
    cacheHitRatePct,
    embeddingCalls: usage.embeddingCalls ?? 0,
    embeddingTokens: usage.embeddingTokens ?? 0,
    estimatedOffPeak,
    estimatedPeak,
    estimatedActive,
    estimatedCredits,
    planName: resolvedPlanName,
    planMonthlyCredits: resolvedMonthlyCredits,
    planSharePct,
    appliedRates: effectiveTier === 'peak' ? peak : offPeak,
    appliedRatesCredits: creditRates,
    note: cm
      ? '已只读联动 dsh-cost-meter 的币种、价表与套餐配置；此处仅统计记忆模块自身调用，总账单请在 Cost 插件查看。'
      : '未检测到 dsh-cost-meter，已按内置多厂商官方参考价换算；仅统计记忆模块自身调用。',
  };
}

// Re-export aliases for backwards compatibility with earlier imports/tests
export const CHINA_OFFICIAL_RATES_CNY = BUILTIN_OFFICIAL_RATES_CNY;
export const PLAN_CREDIT_RATES = BUILTIN_PLAN_CREDIT_RATES;

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDshHomeDir } from './credentials-store.js';

export interface ActiveHostModel {
  provider: string;
  model: string;
}

export interface RateTriple {
  cacheMiss: number;
  cacheHit: number;
  output: number;
}

export interface CostMeterSnapshot {
  installed: boolean;
  currency: string;
  symbol: string;
  pricingCurrency: string;
  fxRates: Record<string, number>;
  peakEnabled: boolean;
  peakWindows: Array<{ start: number; end: number }>;
  planBillingProviders: Record<string, string>;
  codingPlans: Record<string, { enabled?: boolean; planCredits?: number; rates?: Record<string, any> }>;
  modelPrices: Record<string, any>;
  providerPrices: Record<string, Record<string, any>>;
  priceOverrides: Record<string, any>;
}

const PLAN_LABELS: Record<string, string> = {
  qwen: 'Qwen Token Plan',
  zai: 'Z.ai / 智谱 Coding Plan',
  minimax: 'MiniMax Token Plan',
  kimi: 'Kimi Code Plan',
  scnet: 'SCNet 超算 Token Plan',
  volcengine: '火山方舟 Coding Plan',
  'volcengine-agent': '火山方舟 Agent Plan',
  'baidu-coding': '百度千帆 Token Plan',
  'tencent-coding': '腾讯云 Coding Plan',
  'tencent-token': '腾讯云 Token Plan',
  anthropic: 'Claude Pro/Max Plan',
  openrouter: 'OpenRouter Credits',
  siliconflow: 'SiliconFlow 余额',
  opendesign: 'OpenDesign Plan',
  factory: 'Factory Droid Plan',
  commandcode: 'CommandCode Plan',
  clinepass: 'Cline Pass',
  codex: 'OpenAI Codex Plan',
  supergrok: 'SuperGrok Plan',
};

/**
 * Read active default provider/model from ~/.dsh/profiles/desktop/cordis.patch.yml
 * when the plugin does not specify dreamingProvider/dreamingModel explicitly.
 */
export function readHostDefaultModel(dshHome = getDshHomeDir()): ActiveHostModel {
  const patchPath = join(dshHome, 'profiles', 'desktop', 'cordis.patch.yml');
  if (!existsSync(patchPath)) return { provider: '', model: '' };
  try {
    const raw = readFileSync(patchPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    let inDefault = false;
    let provider = '';
    let model = '';
    for (const line of lines) {
      if (/^-\s+id:\s*agent-default-model\b/.test(line)) {
        inDefault = true;
        continue;
      }
      if (inDefault && /^-\s+id:/.test(line)) break;
      if (!inDefault) continue;
      const pm = /^\s+provider:\s*['"]?([^'"#\s]+)['"]?/.exec(line);
      if (pm && pm[1]) provider = pm[1];
      const mm = /^\s+model:\s*['"]?([^'"#\s]+)['"]?/.exec(line);
      if (mm && mm[1]) model = mm[1];
    }
    return { provider, model };
  } catch {
    return { provider: '', model: '' };
  }
}

/**
 * Map a DSH provider ID (e.g. "qwen-token-plan-individual-cn") to dsh-cost-meter's plan/provider key.
 */
export function inferCostPlanKey(providerId: string): string {
  const p = (providerId || '').trim().toLowerCase();
  if (!p) return '';
  if (p.includes('qwen') || p.includes('bailian') || p.includes('dashscope') || p.includes('alibaba')) return 'qwen';
  if (p.includes('kimi') || p.includes('moonshot')) return 'kimi';
  if (p.includes('zhipu') || p.includes('bigmodel') || p.includes('zai') || p.includes('z-ai')) return 'zai';
  if (p.includes('minimax')) return 'minimax';
  if (p.includes('scnet')) return 'scnet';
  if (p.includes('volcengine') || p.includes('ark')) return p.includes('agent') ? 'volcengine-agent' : 'volcengine';
  if (p.includes('baidu') || p.includes('qianfan')) return 'baidu-coding';
  if (p.includes('tencent')) return 'tencent-token';
  if (p.includes('siliconflow')) return 'siliconflow';
  if (p.includes('openrouter')) return 'openrouter';
  if (p.includes('anthropic') || p.includes('claude')) return 'anthropic';
  if (p.includes('openai') || p.includes('codex')) return 'codex';
  if (p.includes('deepseek')) return 'deepseek';
  return p;
}

export function getCostPlanLabel(planKey: string): string {
  if (!planKey) return '通用套餐';
  return PLAN_LABELS[planKey] ?? planKey;
}

function currencySymbol(code: string): string {
  switch ((code || 'CNY').toUpperCase()) {
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'JPY':
      return '¥';
    default:
      return '¥';
  }
}

/**
 * Safely read ONLY non-secret pricing & plan config from dsh-cost-meter's ledger.json.
 * Never reads or returns any apiKey / accessKeyId / secretAccessKey fields!
 */
export function readCostMeterSnapshot(dshHome = getDshHomeDir()): CostMeterSnapshot | null {
  const ledgerPath = join(dshHome, 'storages', 'cost-meter', 'ledger.json');
  if (!existsSync(ledgerPath)) return null;
  try {
    const raw = JSON.parse(readFileSync(ledgerPath, 'utf8')) as { config?: Record<string, any> };
    const cfg = raw?.config;
    if (!cfg || typeof cfg !== 'object') return null;

    const sanitizedPlans: CostMeterSnapshot['codingPlans'] = {};
    if (cfg.codingPlans && typeof cfg.codingPlans === 'object') {
      for (const [k, v] of Object.entries(cfg.codingPlans)) {
        if (!v || typeof v !== 'object') continue;
        const plan = v as Record<string, any>;
        sanitizedPlans[k] = {
          enabled: Boolean(plan.enabled),
          planCredits: typeof plan.planCredits === 'number' && Number.isFinite(plan.planCredits) ? plan.planCredits : 0,
          rates: plan.rates && typeof plan.rates === 'object' ? plan.rates : undefined,
        };
      }
    }

    const currency = typeof cfg.currency === 'string' && cfg.currency ? cfg.currency.toUpperCase() : 'CNY';
    return {
      installed: true,
      currency,
      symbol: typeof cfg.symbol === 'string' && cfg.symbol ? cfg.symbol : currencySymbol(currency),
      pricingCurrency:
        typeof cfg.pricingCurrency === 'string' && cfg.pricingCurrency ? cfg.pricingCurrency.toUpperCase() : 'CNY',
      fxRates: cfg.fxRates && typeof cfg.fxRates === 'object' ? cfg.fxRates : { USD: 1, CNY: 7.0 },
      peakEnabled: Boolean(cfg.peakEnabled ?? true),
      peakWindows: Array.isArray(cfg.peakWindows)
        ? cfg.peakWindows
        : [
            { start: 1, end: 4 },
            { start: 6, end: 10 },
          ],
      planBillingProviders:
        cfg.planBilling?.providers && typeof cfg.planBilling.providers === 'object' ? cfg.planBilling.providers : {},
      codingPlans: sanitizedPlans,
      modelPrices: cfg.prices?.models && typeof cfg.prices.models === 'object' ? cfg.prices.models : {},
      providerPrices: cfg.prices?.providers && typeof cfg.prices.providers === 'object' ? cfg.prices.providers : {},
      priceOverrides: cfg.priceOverrides && typeof cfg.priceOverrides === 'object' ? cfg.priceOverrides : {},
    };
  } catch {
    return null;
  }
}

export function extractTripleFromCostEntry(entry: any, tier: 'off_peak' | 'peak'): RateTriple | null {
  if (!entry || typeof entry !== 'object') return null;
  const sub = tier === 'peak' ? (entry.peak ?? entry.offPeak ?? entry) : (entry.offPeak ?? entry);
  const miss = Number(sub.cacheMiss ?? sub.input ?? entry.cacheMiss ?? entry.input);
  const hit = Number(sub.cacheHit ?? sub.cachedInput ?? entry.cacheHit ?? entry.cachedInput ?? miss);
  const out = Number(sub.output ?? entry.output);
  if (!Number.isFinite(miss) || !Number.isFinite(out)) return null;
  return {
    cacheMiss: Math.max(0, miss),
    cacheHit: Number.isFinite(hit) ? Math.max(0, hit) : Math.max(0, miss),
    output: Math.max(0, out),
  };
}

/**
 * Look up a model's price entry in dsh-cost-meter's snapshot (checks overrides, provider table, and DeepSeek models table).
 */
export function lookupPriceInCostMeter(
  snapshot: CostMeterSnapshot,
  providerId: string,
  modelId: string,
): { entry: any; currency: string; source: string } | null {
  const m = (modelId || '').trim().toLowerCase();
  const p = (providerId || '').trim().toLowerCase();
  if (!m) return null;

  // 1. Exact override
  const override = snapshot.priceOverrides[`${p}/${m}`] ?? snapshot.priceOverrides[m];
  if (override && typeof override === 'object') {
    return { entry: override, currency: override.currency || snapshot.pricingCurrency, source: 'dsh-cost-meter 自定义价' };
  }

  // 2. DeepSeek/top-level models table
  if (snapshot.modelPrices[m]) {
    return { entry: snapshot.modelPrices[m], currency: snapshot.pricingCurrency, source: 'dsh-cost-meter 价表' };
  }

  // 3. Provider-specific table
  const candidates = [p, inferCostPlanKey(p), 'alibaba', 'moonshot', 'z-ai', 'minimax-cn', 'minimax', 'qwen-token-plan-cn'];
  for (const cand of candidates) {
    const tbl = snapshot.providerPrices[cand];
    if (!tbl || typeof tbl !== 'object') continue;
    const hit = tbl[m] ?? Object.entries(tbl).find(([k]) => k.toLowerCase() === m)?.[1];
    if (hit && typeof hit === 'object' && !hit.unpriced) {
      const hasCny = hit.cny && typeof hit.cny === 'object';
      if (hasCny && snapshot.currency === 'CNY') {
        return { entry: hit.cny, currency: 'CNY', source: `dsh-cost-meter (${cand})` };
      }
      return { entry: hit, currency: hit.currency || 'USD', source: `dsh-cost-meter (${cand})` };
    }
  }

  return null;
}

export function convertCurrency(amount: number, fromCode: string, toCode: string, fxRates: Record<string, number>): number {
  const from = (fromCode || 'CNY').toUpperCase();
  const to = (toCode || 'CNY').toUpperCase();
  if (from === to) return amount;
  const fromRate = fxRates[from];
  const toRate = fxRates[to];
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) return amount;
  return (amount / fromRate) * toRate;
}

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { BillingMode, BillingPrefs, PriceTier } from './usage-estimator.js';

export type EmbeddingPreset = 'none' | 'siliconflow_free' | 'custom';

export interface RuntimeMemoryPrefs extends BillingPrefs {
  autoDreamEnabled: boolean;
  autoDreamIdleMinutes: number;
  enableQueryDistill: boolean;
  recentWindowDays: number;
  recentWindowMaxChars: number;
  coreProfileMaxChars: number;
  embeddingPreset: EmbeddingPreset;
  embeddingBaseUrl: string;
  embeddingModel: string;
  embeddingApiKeyEnv: string;
  embeddingDimensions: number;
  dreamingBaseUrl: string;
  dreamingModel: string;
  dreamingApiKeyEnv: string;
}

const PREFS_FILENAME = 'ui-prefs.json';

function prefsPath(storageDir: string): string {
  return join(storageDir, PREFS_FILENAME);
}

export function loadRuntimePrefs(storageDir: string, defaults: RuntimeMemoryPrefs): RuntimeMemoryPrefs {
  const path = prefsPath(storageDir);
  if (!existsSync(path)) return { ...defaults };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<RuntimeMemoryPrefs>;
    return mergeRuntimePrefs(defaults, parsed);
  } catch {
    return { ...defaults };
  }
}

export function saveRuntimePrefs(storageDir: string, prefs: RuntimeMemoryPrefs): void {
  const path = prefsPath(storageDir);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(prefs, null, 2), 'utf8');
}

function asMode(v: unknown, fallback: BillingMode): BillingMode {
  return v === 'auto' || v === 'official_cny' || v === 'plan_quota' ? v : fallback;
}

function asTier(v: unknown, fallback: PriceTier): PriceTier {
  return v === 'auto' || v === 'off_peak' || v === 'peak' ? v : fallback;
}

function asEmbeddingPreset(v: unknown, fallback: EmbeddingPreset): EmbeddingPreset {
  return v === 'none' || v === 'siliconflow_free' || v === 'custom' ? v : fallback;
}

function asNum(v: unknown, fallback: number, min = 0, max = 10_000_000): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function asStr(v: unknown, fallback: string, maxLen = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, maxLen) : fallback;
}

export function mergeRuntimePrefs(
  base: RuntimeMemoryPrefs,
  patch: Partial<Record<string, unknown>>,
): RuntimeMemoryPrefs {
  const nextPreset = asEmbeddingPreset(patch.embeddingPreset, base.embeddingPreset);
  let embeddingBaseUrl = asStr(patch.embeddingBaseUrl, base.embeddingBaseUrl, 240);
  let embeddingModel = asStr(patch.embeddingModel, base.embeddingModel, 120);
  let embeddingApiKeyEnv = asStr(patch.embeddingApiKeyEnv, base.embeddingApiKeyEnv, 64);

  if (patch.embeddingPreset === 'siliconflow_free') {
    embeddingBaseUrl = embeddingBaseUrl || 'https://api.siliconflow.cn/v1';
    embeddingModel = embeddingModel || 'BAAI/bge-m3';
    embeddingApiKeyEnv = embeddingApiKeyEnv || 'SILICONFLOW_API_KEY';
  }

  return {
    autoDreamEnabled: asBool(patch.autoDreamEnabled, base.autoDreamEnabled),
    autoDreamIdleMinutes: asNum(patch.autoDreamIdleMinutes, base.autoDreamIdleMinutes, 1, 180),
    enableQueryDistill: asBool(patch.enableQueryDistill, base.enableQueryDistill),
    recentWindowDays: asNum(patch.recentWindowDays, base.recentWindowDays, 1, 90),
    recentWindowMaxChars: asNum(patch.recentWindowMaxChars, base.recentWindowMaxChars, 500, 30_000),
    coreProfileMaxChars: asNum(patch.coreProfileMaxChars, base.coreProfileMaxChars, 500, 20_000),
    billingMode: asMode(patch.billingMode, base.billingMode),
    priceTier: asTier(patch.priceTier, base.priceTier),
    planName: asStr(patch.planName, base.planName, 60),
    planMonthlyCredits: asNum(patch.planMonthlyCredits, base.planMonthlyCredits, 0, 10_000_000),
    customInputCnyPerM: asNum(patch.customInputCnyPerM, base.customInputCnyPerM, 0, 1000),
    customCacheHitCnyPerM: asNum(patch.customCacheHitCnyPerM, base.customCacheHitCnyPerM, 0, 1000),
    customOutputCnyPerM: asNum(patch.customOutputCnyPerM, base.customOutputCnyPerM, 0, 1000),
    customInputCreditsPerM: asNum(patch.customInputCreditsPerM, base.customInputCreditsPerM, 0, 10_000),
    customCacheHitCreditsPerM: asNum(patch.customCacheHitCreditsPerM, base.customCacheHitCreditsPerM, 0, 10_000),
    customOutputCreditsPerM: asNum(patch.customOutputCreditsPerM, base.customOutputCreditsPerM, 0, 10_000),
    embeddingPreset: nextPreset,
    embeddingBaseUrl,
    embeddingModel,
    embeddingApiKeyEnv,
    embeddingDimensions: asNum(patch.embeddingDimensions, base.embeddingDimensions, 0, 8192),
    dreamingBaseUrl: asStr(patch.dreamingBaseUrl, base.dreamingBaseUrl, 240),
    dreamingModel: asStr(patch.dreamingModel, base.dreamingModel, 120),
    dreamingApiKeyEnv: asStr(patch.dreamingApiKeyEnv, base.dreamingApiKeyEnv, 64),
  };
}

import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BillingMode, PriceTier } from './usage-estimator.js';
import type { RuntimeMemoryPrefs } from './prefs.js';

export interface PluginRawConfig {
  enabled?: unknown;
  storageDir?: unknown;
  dshHome?: unknown;
  autoDreamEnabled?: unknown;
  autoDreamIdleMs?: unknown;
  enableQueryDistill?: unknown;
  dreamingProvider?: unknown;
  dreamingModel?: unknown;
  dreamingBaseUrl?: unknown;
  dreamingApiKeyEnv?: unknown;
  embeddingBaseUrl?: unknown;
  embeddingModel?: unknown;
  embeddingApiKeyEnv?: unknown;
  embeddingDimensions?: unknown;
  recentWindowDays?: unknown;
  recentWindowMaxChars?: unknown;
  coreProfileMaxChars?: unknown;
  billingMode?: unknown;
  priceTier?: unknown;
  planName?: unknown;
  planMonthlyCredits?: unknown;
  customInputCnyPerM?: unknown;
  customCacheHitCnyPerM?: unknown;
  customOutputCnyPerM?: unknown;
  customInputCreditsPerM?: unknown;
  customCacheHitCreditsPerM?: unknown;
  customOutputCreditsPerM?: unknown;
}

export interface ResolvedPluginConfig {
  enabled: boolean;
  storageDir: string;
  autoDreamEnabled: boolean;
  autoDreamIdleMs: number;
  enableQueryDistill: boolean;
  dreamingProvider: string;
  dreamingModel: string;
  dreamingBaseUrl: string;
  dreamingApiKeyEnv: string;
  embeddingBaseUrl: string;
  embeddingModel: string;
  embeddingApiKeyEnv: string;
  embeddingDimensions: number;
  recentWindowDays: number;
  recentWindowMaxChars: number;
  coreProfileMaxChars: number;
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

/**
 * Unwrap a schemastery volatile reference `{ get() }` or return plain value.
 */
export function readVolatile<T>(value: T | { get(): T } | undefined): T | undefined {
  if (value !== null && typeof value === 'object' && 'get' in value && typeof (value as { get: unknown }).get === 'function') {
    try {
      return (value as { get(): T }).get();
    } catch {
      return undefined;
    }
  }
  return value as T | undefined;
}

function asString(v: unknown, fallback = ''): string {
  const val = readVolatile(v);
  return typeof val === 'string' ? val.trim() : fallback;
}

function asBoolean(v: unknown, fallback: boolean): boolean {
  const val = readVolatile(v);
  return typeof val === 'boolean' ? val : fallback;
}

function asNumber(v: unknown, fallback: number, min = 0): number {
  const val = readVolatile(v);
  return typeof val === 'number' && Number.isFinite(val) && val >= min ? val : fallback;
}

export function resolveStorageDir(raw?: PluginRawConfig, envHome = process.env.DSH_HOME): string {
  const explicit = asString(raw?.storageDir);
  if (explicit) return explicit;
  const dshHome = asString(raw?.dshHome) || envHome || join(homedir(), '.dsh');
  return join(dshHome, 'pa-memory');
}

export function resolvePluginConfig(raw?: PluginRawConfig): ResolvedPluginConfig {
  const bm = asString(raw?.billingMode, 'auto');
  const pt = asString(raw?.priceTier, 'auto');
  return {
    enabled: asBoolean(raw?.enabled, true),
    storageDir: resolveStorageDir(raw),
    autoDreamEnabled: asBoolean(raw?.autoDreamEnabled, true),
    autoDreamIdleMs: asNumber(raw?.autoDreamIdleMs, 5 * 60 * 1000, 10_000),
    enableQueryDistill: asBoolean(raw?.enableQueryDistill, false),
    dreamingProvider: asString(raw?.dreamingProvider),
    dreamingModel: asString(raw?.dreamingModel),
    dreamingBaseUrl: asString(raw?.dreamingBaseUrl),
    dreamingApiKeyEnv: asString(raw?.dreamingApiKeyEnv),
    embeddingBaseUrl: asString(raw?.embeddingBaseUrl),
    embeddingModel: asString(raw?.embeddingModel),
    embeddingApiKeyEnv: asString(raw?.embeddingApiKeyEnv),
    embeddingDimensions: asNumber(raw?.embeddingDimensions, 0, 0),
    recentWindowDays: asNumber(raw?.recentWindowDays, 21, 1),
    recentWindowMaxChars: asNumber(raw?.recentWindowMaxChars, 8000, 500),
    coreProfileMaxChars: asNumber(raw?.coreProfileMaxChars, 5500, 500),
    billingMode: bm === 'plan_quota' ? 'plan_quota' : bm === 'official_cny' ? 'official_cny' : 'auto',
    priceTier: pt === 'peak' || pt === 'off_peak' ? pt : 'auto',
    planName: asString(raw?.planName, ''),
    planMonthlyCredits: asNumber(raw?.planMonthlyCredits, 0, 0),
    customInputCnyPerM: asNumber(raw?.customInputCnyPerM, 0, 0),
    customCacheHitCnyPerM: asNumber(raw?.customCacheHitCnyPerM, 0, 0),
    customOutputCnyPerM: asNumber(raw?.customOutputCnyPerM, 0, 0),
    customInputCreditsPerM: asNumber(raw?.customInputCreditsPerM, 0, 0),
    customCacheHitCreditsPerM: asNumber(raw?.customCacheHitCreditsPerM, 0, 0),
    customOutputCreditsPerM: asNumber(raw?.customOutputCreditsPerM, 0, 0),
  };
}

export function configToDefaultPrefs(cfg: ResolvedPluginConfig): RuntimeMemoryPrefs {
  const embeddingPreset =
    cfg.embeddingBaseUrl && cfg.embeddingModel
      ? cfg.embeddingBaseUrl.includes('siliconflow')
        ? 'siliconflow_free'
        : 'custom'
      : 'none';
  return {
    autoDreamEnabled: cfg.autoDreamEnabled,
    autoDreamIdleMinutes: Math.max(1, Math.round(cfg.autoDreamIdleMs / 60_000)),
    enableQueryDistill: cfg.enableQueryDistill,
    recentWindowDays: cfg.recentWindowDays,
    recentWindowMaxChars: cfg.recentWindowMaxChars,
    coreProfileMaxChars: cfg.coreProfileMaxChars,
    billingMode: cfg.billingMode,
    priceTier: cfg.priceTier,
    planName: cfg.planName,
    planMonthlyCredits: cfg.planMonthlyCredits,
    customInputCnyPerM: cfg.customInputCnyPerM,
    customCacheHitCnyPerM: cfg.customCacheHitCnyPerM,
    customOutputCnyPerM: cfg.customOutputCnyPerM,
    customInputCreditsPerM: cfg.customInputCreditsPerM,
    customCacheHitCreditsPerM: cfg.customCacheHitCreditsPerM,
    customOutputCreditsPerM: cfg.customOutputCreditsPerM,
    embeddingPreset,
    embeddingBaseUrl: cfg.embeddingBaseUrl,
    embeddingModel: cfg.embeddingModel,
    embeddingApiKeyEnv: cfg.embeddingApiKeyEnv || 'SILICONFLOW_API_KEY',
    embeddingDimensions: cfg.embeddingDimensions,
    dreamingBaseUrl: cfg.dreamingBaseUrl,
    dreamingModel: cfg.dreamingModel,
    dreamingApiKeyEnv: cfg.dreamingApiKeyEnv || 'PA_MEMORY_DREAMING_API_KEY',
  };
}

/**
 * Dynamically load schemastery even when plugin is linked outside profile/node_modules.
 */
export async function tryLoadConfigSchema(): Promise<unknown> {
  let z: any;
  try {
    const mod = (await import('@deepseek-ai/schemastery' as string)) as { default?: any };
    z = mod?.default ?? mod;
  } catch {
    try {
      const req = createRequire(import.meta.url);
      const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
      const candidate = join(dshHome, 'profiles', 'desktop', 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.mjs');
      if (existsSync(candidate)) {
        const mod = await import(`file:///${candidate.replace(/\\/g, '/')}`);
        z = mod?.default ?? mod;
      } else {
        const mod = req('@deepseek-ai/schemastery');
        z = mod?.default ?? mod;
      }
    } catch {
      return undefined;
    }
  }
  if (!z || typeof z.object !== 'function') return undefined;
  const maybeVolatile = (field: any) => (typeof field?.volatile === 'function' ? field.volatile() : field);
  return z.object({
    enabled: maybeVolatile(z.boolean().default(true)).description('启用长期记忆插件'),
    storageDir: z.string().default('').description('记忆库本地目录（留空默认 ~/.dsh/pa-memory）'),
    autoDreamEnabled: maybeVolatile(z.boolean().default(true)).description('空闲后自动后台整理（Dreaming）'),
    autoDreamIdleMs: z.number().default(5 * 60 * 1000).description('空闲触发阈值（毫秒，默认 5 分钟）'),
    enableQueryDistill: maybeVolatile(z.boolean().default(false)).description('长结果查询时可选调用模型精炼'),
    dreamingProvider: z.string().default('').description('后台整理使用的模型 Provider（留空跟随宿主默认）'),
    dreamingModel: z.string().default('').description('后台整理使用的模型 ID'),
    dreamingBaseUrl: z.string().default('').description('可选：独立 OpenAI 兼容接口 Base URL'),
    dreamingApiKeyEnv: z.string().default('').description('可选：独立接口对应的 API Key 环境变量名'),
    embeddingBaseUrl: z.string().default('').description('可选：Embedding 接口 Base URL（推荐硅基流动免费 bge-m3）'),
    embeddingModel: z.string().default('').description('可选：Embedding 模型名，如 BAAI/bge-m3'),
    embeddingApiKeyEnv: z.string().default('').description('可选：Embedding API Key 环境变量名，如 SILICONFLOW_API_KEY'),
    embeddingDimensions: z.number().default(0).description('可选：向量维度（0 表示自动）'),
    recentWindowDays: z.number().default(21).description('近期原话窗口天数'),
    recentWindowMaxChars: z.number().default(8000).description('近期原话窗口最大字符数'),
    coreProfileMaxChars: z.number().default(5500).description('长期综合画像最大字符数'),
    billingMode: maybeVolatile(z.string().default('auto')).description('费用显示模式：auto（跟随 dsh-cost-meter）/ official_cny / plan_quota'),
    priceTier: maybeVolatile(z.string().default('auto')).description('官方定价时段：auto / off_peak / peak'),
    planName: z.string().default('').description('可选：自定义套餐名称（留空自动识别）'),
    planMonthlyCredits: z.number().default(0).description('可选：套餐月度总额度（留空自动跟随 cost-meter）'),
  });
}

export const Config = await tryLoadConfigSchema();

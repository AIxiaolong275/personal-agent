import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply, type CordisContextLike } from '../packages/dsh-memory-plugin/dist/index.js';

describe('dsh-pa-memory plugin (mock Cordis host)', () => {
  it('registers hot-context with interpolate:false, caches per session, registers 4 tools, skips subagents, and cleans up', async () => {
    const storageDir = mkdtempSync(join(tmpdir(), 'dsh-pa-mem-test-'));
    const sections: Array<any> = [];
    const tools: Array<any> = [];
    const commands = new Map<string, any>();
    const listeners = new Map<string, Array<(...args: any[]) => any>>();
    const cleanups: Array<() => void> = [];

    const mockCtx: CordisContextLike = {
      effect(fn) {
        const d = fn();
        if (typeof d === 'function') cleanups.push(d);
      },
      inject(_services, cb) {
        cb(mockCtx);
      },
      on(event, fn) {
        const arr = listeners.get(event) ?? [];
        arr.push(fn);
        listeners.set(event, arr);
        return () => {
          listeners.set(event, (listeners.get(event) ?? []).filter((f) => f !== fn));
        };
      },
      systemPrompt: {
        section(spec) {
          sections.push(spec);
          return () => {};
        },
      },
      tools: {
        register(tool) {
          tools.push(tool);
          return () => {};
        },
      },
      commands: {
        register(cmd) {
          commands.set(cmd.name, cmd);
          return () => {};
        },
      },
      llm: {
        async *stream() {
          yield { type: 'text-delta', delta: '{"worthy":false,"units":[],"seeds":[]}' };
          yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } };
        },
      },
    };

    apply(mockCtx, { storageDir, autoDreamEnabled: false });

    // Wait one microtask for async optional defineTool import fallback
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(sections.length, 1);
    assert.equal(sections[0].interpolate, false, 'MUST disable template interpolation so {{ in memory cannot crash DSH');
    assert.deepEqual(
      tools.map((t) => t.name).sort(),
      ['memory_bio', 'memory_open', 'memory_read_turns', 'memory_search'],
    );
    assert.ok(commands.has('memory'));

    // Emit user + assistant messages on normal session AND subagent session
    const emit = (event: string, ...args: any[]) => {
      for (const fn of listeners.get(event) ?? []) fn(...args);
    };

    emit(
      'session/event',
      { id: 'sess_main', header: { title: '主会话' } },
      { type: 'user/message', seq: 1, time: '2026-12-30T10:00:00Z', data: { id: 'm1', source: { kind: 'user' }, content: [{ type: 'text', text: '包含模板符 {{danger}} 的重要笔记，记住以后默认简体中文。' }] } },
    );
    emit(
      'session/event',
      { id: 'sess_main', header: { title: '主会话' } },
      { type: 'assistant/message', seq: 2, time: '2026-12-30T10:00:05Z', data: { id: 'm2', content: [{ type: 'thinking', text: '私密思考过程绝不能落盘' }, { type: 'text', text: '收到，后续保持简体中文。' }] } },
    );
    // Subagent session MUST be ignored
    emit(
      'session/event',
      { id: 'sess_sub', header: { title: '子会话', parentSessionId: 'sess_main' } },
      { type: 'user/message', seq: 1, time: '2026-12-30T10:01:00Z', data: { id: 'sm1', source: { kind: 'user' }, content: [{ type: 'text', text: '子代理内部噪音消息' }] } },
    );

    const status = await commands.get('memory').handler({ rawInput: 'status' });
    assert.equal(status.kind, 'success');
    assert.ok(status.text.includes('会话: 1'), `expected 1 session (subagent skipped), got:\n${status.text}`);
    assert.ok(status.text.includes('原文轮次: 2'));

    // Thinking block must not be indexed/stored
    const thinkSearch = await commands.get('memory').handler({ rawInput: 'search 私密思考过程' });
    assert.ok(!thinkSearch.text.includes('私密思考过程'));

    // Hot context must stay cached inside the same session
    const hot1 = sections[0].text({ session: { id: 'sess_new' } });
    assert.ok(hot1.includes('{{danger}}'));
    const hot2 = sections[0].text({ session: { id: 'sess_new' } });
    assert.equal(hot1, hot2);

    // Clean teardown
    for (const c of cleanups) c();
    assert.equal((listeners.get('session/event') ?? []).length, 0);
  });

  it('never reads injected services directly off a strict Cordis Proxy', async () => {
    const storageDir = mkdtempSync(join(tmpdir(), 'dsh-pa-mem-proxy-'));
    const injectedServices = new Set(['llm', 'workingDirectory', 'systemPrompt', 'tools', 'commands']);
    const cleanups: Array<() => void> = [];
    const registeredTools: Array<string> = [];
    const sections: Array<any> = [];

    const makeStrictProxy = (allowed: Set<string>): CordisContextLike => {
      const base: any = {
        logger: { info() {}, warn() {}, error() {} },
        effect(fn: () => void | (() => void)) {
          const d = fn();
          if (typeof d === 'function') cleanups.push(d);
        },
        inject(services: string[], cb: (scope: CordisContextLike) => void) {
          cb(makeStrictProxy(new Set([...allowed, ...services])));
        },
        on() {
          return () => {};
        },
        llm: {
          async *stream() {
            yield { type: 'text-delta', delta: '{}' };
          },
        },
        workingDirectory: { get: () => 'D:/workspace' },
        systemPrompt: {
          section(spec: any) {
            sections.push(spec);
            return () => {};
          },
        },
        tools: {
          register(tool: any) {
            registeredTools.push(tool.name);
            return () => {};
          },
        },
        commands: { register: () => () => {} },
      };
      return new Proxy(base, {
        get(target, prop) {
          if (typeof prop === 'string' && injectedServices.has(prop) && !allowed.has(prop)) {
            throw new Error(`cannot get property "${prop}" without inject`);
          }
          return target[prop];
        },
      });
    };

    const strictRoot = makeStrictProxy(new Set());
    apply(strictRoot, { storageDir, autoDreamEnabled: false });
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(sections.length, 1);
    assert.ok(typeof sections[0].text({ session: { id: 'proxy-s1' } }) === 'string');
    assert.equal(registeredTools.length, 4);
    for (const c of cleanups) c();
  });

  it('registers tools synchronously with valid JSON Schema (no invalid required:true on properties)', () => {
    const storageDir = mkdtempSync(join(tmpdir(), 'dsh-pa-mem-schema-'));
    const tools: Array<any> = [];
    const cleanups: Array<() => void> = [];
    const mockCtx: CordisContextLike = {
      effect(fn) {
        const d = fn();
        if (typeof d === 'function') cleanups.push(d);
      },
      inject(_s, cb) {
        cb(mockCtx);
      },
      tools: {
        register(tool) {
          tools.push(tool);
          return () => {};
        },
      },
    };
    apply(mockCtx, { storageDir, autoDreamEnabled: false });
    // MUST be registered synchronously without waiting for microtasks
    assert.equal(tools.length, 4);
    for (const t of tools) {
      assert.equal(t.parameters.type, 'object');
      assert.equal(t.output.schema.type, 'string');
      assert.equal(typeof t.output.render, 'function');
      for (const [k, prop] of Object.entries<any>(t.parameters.properties)) {
        assert.equal('required' in prop, false, `tool ${t.name}.${k} must not carry boolean required inside JSON Schema property`);
      }
    }
    for (const c of cleanups) c();
  });

  it('computes dual-mode cost estimates (official CNY & plan Credits) and serves web API + prefs', async () => {
    const { estimateMemoryUsage } = await import('../packages/dsh-memory-plugin/dist/usage-estimator.js');
    const usage = {
      llmCalls: 52,
      inputTokens: 578432,
      cachedInputTokens: 133056,
      outputTokens: 184589,
      embeddingCalls: 0,
      embeddingTokens: 0,
    };
    const offPeakEst = estimateMemoryUsage(usage, { providerId: 'deepseek', modelId: 'deepseek-v4.1-flash', costMeter: null }, {
      billingMode: 'auto',
      priceTier: 'off_peak',
      planName: '',
      planMonthlyCredits: 1000,
      customInputCnyPerM: 0,
      customCacheHitCnyPerM: 0,
      customOutputCnyPerM: 0,
      customInputCreditsPerM: 0,
      customCacheHitCreditsPerM: 0,
      customOutputCreditsPerM: 0,
    });
    assert.equal(offPeakEst.effectiveMode, 'official_api');
    assert.ok(offPeakEst.estimatedOffPeak > 1.1 && offPeakEst.estimatedOffPeak < 1.3);
    assert.ok(offPeakEst.estimatedPeak > offPeakEst.estimatedOffPeak * 1.9);
    assert.ok(offPeakEst.estimatedCredits > 3.5 && offPeakEst.estimatedCredits < 3.7);
    assert.ok(offPeakEst.planSharePct > 0.3 && offPeakEst.planSharePct < 0.4);

    // Auto mode detects plan from dsh-cost-meter snapshot for ANY vendor (e.g. zai / qwen)
    const fakeCostMeter: any = {
      installed: true,
      currency: 'CNY',
      symbol: '¥',
      pricingCurrency: 'CNY',
      fxRates: { USD: 1, CNY: 7 },
      peakEnabled: true,
      peakWindows: [{ start: 1, end: 4 }, { start: 6, end: 10 }],
      planBillingProviders: { zai: 'plan', siliconflow: 'api' },
      codingPlans: { zai: { enabled: true, planCredits: 500 } },
      modelPrices: {},
      providerPrices: {},
      priceOverrides: {},
    };
    const zaiPlanEst = estimateMemoryUsage(usage, { providerId: 'zhipu-coding', modelId: 'glm-5.2', costMeter: fakeCostMeter }, {
      billingMode: 'auto',
      priceTier: 'off_peak',
      planName: '',
      planMonthlyCredits: 0,
      customInputCnyPerM: 0,
      customCacheHitCnyPerM: 0,
      customOutputCnyPerM: 0,
      customInputCreditsPerM: 0,
      customCacheHitCreditsPerM: 0,
      customOutputCreditsPerM: 0,
    });
    assert.equal(zaiPlanEst.effectiveMode, 'plan_quota');
    assert.ok(zaiPlanEst.planName.includes('智谱'));
    assert.equal(zaiPlanEst.planMonthlyCredits, 500);

    // Credential store round-trip in isolated temp dir (never touches real ~/.dsh/.credentials.yaml)
    const { setCredentialRef, getMaskedCredentialStatus, resolveCredentialSecret, deleteCredentialRef } = await import(
      '../packages/dsh-memory-plugin/dist/credentials-store.js'
    );
    const credDir = mkdtempSync(join(tmpdir(), 'dsh-pa-cred-test-'));
    setCredentialRef('TEST_EMB_KEY', 'demo-token-placeholder-123456', credDir);
    assert.equal(resolveCredentialSecret('TEST_EMB_KEY', credDir), 'demo-token-placeholder-123456');
    const masked = getMaskedCredentialStatus('TEST_EMB_KEY', credDir);
    assert.equal(masked.configured, true);
    assert.equal(masked.source, 'credentials_yaml');
    assert.ok(!masked.masked.includes('placeholder'), 'masked status must never leak plaintext secret');
    assert.equal(deleteCredentialRef('TEST_EMB_KEY', credDir), true);
    assert.equal(getMaskedCredentialStatus('TEST_EMB_KEY', credDir).configured, false);

    // Verify webServer routes register cleanly on strict Proxy and update_prefs persists
    const storageDir = mkdtempSync(join(tmpdir(), 'dsh-pa-mem-web-'));
    const routes = new Map<string, any>();
    const cleanups: Array<() => void> = [];
    const injected = new Set(['llm', 'workingDirectory', 'systemPrompt', 'tools', 'commands', 'webServer']);
    const makeStrict = (allowed: Set<string>): any => new Proxy({
      logger: { info() {}, warn() {}, error() {} },
      effect(fn: () => void | (() => void)) {
        const d = fn();
        if (typeof d === 'function') cleanups.push(d);
      },
      inject(svcs: string[], cb: (s: any) => void) {
        cb(makeStrict(new Set([...allowed, ...svcs])));
      },
      on() { return () => {}; },
      webServer: {
        register(spec: any) { routes.set(spec.path, spec.handler); },
      },
    }, {
      get(target: Record<string | symbol, unknown>, prop) {
        if (typeof prop === 'string' && injected.has(prop) && !allowed.has(prop)) {
          throw new Error(`cannot get property "${prop}" without inject`);
        }
        return target[prop];
      },
    });

    // Reset global route bridge for isolated test
    delete (globalThis as Record<string, unknown>).__dshPaMemoryRouteBridge;
    apply(makeStrict(new Set()), { storageDir, autoDreamEnabled: false });
    assert.ok(routes.has('/pa-memory/overview'));
    assert.ok(routes.has('/pa-memory/action'));

    const callRoute = async (path: string, method: string, body?: unknown) => {
      let status = 200;
      let raw = '';
      const req: any = {
        method,
        url: path,
        async *[Symbol.asyncIterator]() {
          if (body !== undefined) yield Buffer.from(JSON.stringify(body), 'utf8');
        },
      };
      const res: any = {
        writeHead(s: number) { status = s; },
        end(s: string) { raw = s; },
      };
      await routes.get(path.split('?')[0] ?? path)(req, res);
      return { status, json: JSON.parse(raw) };
    };

    const ov1 = await callRoute('/pa-memory/overview', 'GET');
    assert.equal(ov1.status, 200);
    assert.equal(ov1.json.ok, true);
    assert.equal(ov1.json.prefs.billingMode, 'auto');

    const upd = await callRoute('/pa-memory/action', 'POST', { action: 'update_prefs', prefs: { billingMode: 'plan_quota', planMonthlyCredits: 500 } });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.prefs.billingMode, 'plan_quota');
    assert.equal(upd.json.prefs.planMonthlyCredits, 500);

    const ov2 = await callRoute('/pa-memory/overview', 'GET');
    assert.equal(ov2.json.usageEstimate.effectiveMode, 'plan_quota');

    for (const c of cleanups) c();
  });
});

/* dsh-pa-memory — browser half (zero-build DSH 0.4 web settings panel) */
(function () {
  var loader = window.__ModuleLoader__;
  if (!loader || typeof loader.load !== 'function') return;
  var ID = 'dsh-pa-memory';
  try {
    if (loader.mode === 'queue' && Array.isArray(loader.pendingQueue)) {
      for (var i = 0; i < loader.pendingQueue.length; i += 1) {
        if (loader.pendingQueue[i] && loader.pendingQueue[i].id === ID) return;
      }
    }
    loader.load({
      id: ID,
      factory: function (require) {
        var module = { exports: {} };
        var exports = module.exports;
        var React = require('react');
        var h = React.createElement;
        var useState = React.useState;
        var useEffect = React.useEffect;
        var useCallback = React.useCallback;

        var STYLE_ID = 'dsh-pa-memory-ui-css';
        var CSS = [
          '.pam-root{max-width:860px;display:flex;flex-direction:column;gap:14px;color:var(--dsw-alias-label-primary,inherit);font-size:13.5px;line-height:1.55}',
          '.pam-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
          '.pam-title-box{display:flex;align-items:center;gap:10px}',
          '.pam-badge{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,#3b82f6,#4f46e5);display:flex;align-items:center;justify-content:center;flex:none;box-shadow:0 2px 8px rgba(79,70,229,.25)}',
          '.pam-title{font-size:17px;font-weight:600;margin:0}',
          '.pam-sub{font-size:12px;opacity:.65;margin:0}',
          '.pam-tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.22));padding-bottom:8px}',
          '.pam-tab{font:inherit;font-size:13px;padding:6px 12px;border-radius:8px;border:none;background:transparent;color:inherit;opacity:.75;cursor:pointer;transition:background .15s}',
          '.pam-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));opacity:1}',
          '.pam-tab[data-active="1"]{background:var(--dsw-alias-bg-module-platform,rgba(79,70,229,.12));color:var(--dsw-alias-state-business-primary,#4f46e5);font-weight:600;opacity:1}',
          '.pam-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(122px,1fr));gap:10px}',
          '.pam-kpi{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.2));border-radius:12px;padding:12px 14px;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.04))}',
          '.pam-kpi-v{font-size:22px;font-weight:700;letter-spacing:-.02em;line-height:1.2}',
          '.pam-kpi-k{font-size:12px;opacity:.62;margin-top:3px}',
          '.pam-card{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.2));border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.03))}',
          '.pam-card-h{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
          '.pam-h3{font-size:14.5px;font-weight:600;margin:0}',
          '.pam-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
          '.pam-btn{font:inherit;font-size:12.5px;padding:5px 11px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:5px}',
          '.pam-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}',
          '.pam-btn:disabled{opacity:.45;cursor:default}',
          '.pam-btn-primary{background:#4f46e5;border-color:#4f46e5;color:#fff}',
          '.pam-btn-primary:hover:not(:disabled){background:#4338ca}',
          '.pam-btn-danger{color:#dc2626;border-color:rgba(220,38,38,.35)}',
          '.pam-pill{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;padding:2px 8px;border-radius:999px;border:1px solid rgba(127,127,127,.22);white-space:nowrap}',
          '.pam-pill-u{background:rgba(59,130,246,.12);border-color:rgba(59,130,246,.3);color:#2563eb}',
          '.pam-pill-a{background:rgba(148,163,184,.16);border-color:rgba(148,163,184,.35)}',
          '.pam-pill-ok{background:rgba(16,185,129,.12);border-color:rgba(16,185,129,.3);color:#059669}',
          '.pam-pill-warn{background:rgba(245,158,11,.14);border-color:rgba(245,158,11,.35);color:#b45309}',
          '.pam-pill-corr{background:rgba(239,68,68,.12);border-color:rgba(239,68,68,.3);color:#dc2626}',
          '.pam-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));border-radius:8px;overflow:hidden}',
          '.pam-seg button{font:inherit;font-size:12px;padding:4px 10px;border:none;background:transparent;color:inherit;cursor:pointer}',
          '.pam-seg button[data-active="1"]{background:#4f46e5;color:#fff;font-weight:600}',
          '.pam-bar{height:7px;border-radius:999px;background:rgba(127,127,127,.16);overflow:hidden}',
          '.pam-bar-fill{height:100%;background:linear-gradient(90deg,#3b82f6,#6366f1);border-radius:999px;transition:width .25s}',
          '.pam-cost-big{font-size:26px;font-weight:700;letter-spacing:-.02em}',
          '.pam-input{font:inherit;font-size:13px;padding:6px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));background:transparent;color:inherit;min-width:0}',
          '.pam-input-sm{width:92px}',
          '.pam-input-grow{flex:1;min-width:180px}',
          '.pam-item{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18));border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px}',
          '.pam-pre{margin:0;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.55;background:rgba(127,127,127,.08);padding:10px 12px;border-radius:8px;max-height:360px;overflow:auto}',
          '.pam-msg{font-size:12.5px;padding:7px 11px;border-radius:8px;background:rgba(16,185,129,.12);color:#047857}',
          '.pam-err{font-size:12.5px;padding:7px 11px;border-radius:8px;background:rgba(239,68,68,.12);color:#b91c1c}',
          '.pam-muted{font-size:12px;opacity:.62}',
          '.pam-dossier-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}',
          '.pam-dossier-card{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.2));border-radius:12px;padding:12px 14px;cursor:pointer;display:flex;flex-direction:column;gap:6px;text-align:left;background:transparent;color:inherit;font:inherit}',
          '.pam-dossier-card:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}',
          '.pam-kv{display:grid;grid-template-columns:150px 1fr;gap:8px 12px;align-items:center;font-size:13px}',
          '.pam-note{border-left:3px solid #f59e0b;padding:6px 10px;background:rgba(245,158,11,.08);border-radius:0 8px 8px 0;font-size:12px}',
          '.pam-code{font-family:ui-monospace,Consolas,monospace;font-size:12px;opacity:.8}'
        ].join('');

        var TAG_LABELS = {
          ALL: '全部',
          USER_FACT: '事实',
          USER_CORRECTION: '纠偏',
          USER_CONSTRAINT: '约束',
          USER_PREFERENCE: '偏好',
          USER_PLAN: '计划',
          PRIOR_ASSISTANT_OUTPUT: '助手输出'
        };

        function ensureStyles() {
          if (typeof document === 'undefined') return;
          if (document.querySelector('style[data-plugin-css="' + STYLE_ID + '"]')) return;
          var el = document.createElement('style');
          el.dataset.plugin = ID;
          el.dataset.pluginCss = STYLE_ID;
          el.textContent = CSS;
          document.head.appendChild(el);
        }

        function fmtNum(n) {
          var v = Number(n) || 0;
          if (v >= 10000) return (v / 10000).toFixed(2) + ' 万';
          return v.toLocaleString('zh-CN');
        }

        function fmtDate(iso) {
          if (!iso) return '—';
          return String(iso).slice(0, 16).replace('T', ' ');
        }

        async function apiGet(path) {
          var res = await fetch('/pa-memory/' + path, { cache: 'no-store' });
          var data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || ('HTTP ' + res.status));
          return data;
        }

        async function apiPost(body) {
          var res = await fetch('/pa-memory/action', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body)
          });
          var data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || ('HTTP ' + res.status));
          return data;
        }

        function iconLayers() {
          return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: '#fff', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' },
            h('path', { d: 'M12 2L2 7l10 5 10-5-10-5z' }),
            h('path', { d: 'M2 12l10 5 10-5' }),
            h('path', { d: 'M2 17l10 5 10-5' }));
        }

        function tagPillClass(tag) {
          if (tag === 'USER_CORRECTION') return 'pam-pill pam-pill-corr';
          if (tag === 'USER_CONSTRAINT') return 'pam-pill pam-pill-warn';
          if (tag === 'PRIOR_ASSISTANT_OUTPUT') return 'pam-pill pam-pill-a';
          return 'pam-pill pam-pill-u';
        }

        function Panel() {
          var _tab = useState('overview'); var tab = _tab[0]; var setTab = _tab[1];
          var _ov = useState(null); var overview = _ov[0]; var setOverview = _ov[1];
          var _dos = useState([]); var dossiers = _dos[0]; var setDossiers = _dos[1];
          var _selDos = useState(null); var selectedDossier = _selDos[0]; var setSelectedDossier = _selDos[1];
          var _units = useState({ total: 0, items: [] }); var units = _units[0]; var setUnits = _units[1];
          var _tag = useState('ALL'); var tagFilter = _tag[0]; var setTagFilter = _tag[1];
          var _unitQ = useState(''); var unitQ = _unitQ[0]; var setUnitQ = _unitQ[1];
          var _sess = useState([]); var sessions = _sess[0]; var setSessions = _sess[1];
          var _bio = useState({ bioItems: [], tombstones: [], seeds: [] }); var bioData = _bio[0]; var setBioData = _bio[1];
          var _sq = useState(''); var searchQ = _sq[0]; var setSearchQ = _sq[1];
          var _sr = useState(null); var searchRes = _sr[0]; var setSearchRes = _sr[1];
          var _turns = useState(null); var turnsView = _turns[0]; var setTurnsView = _turns[1];
          var _bioNew = useState(''); var bioNew = _bioNew[0]; var setBioNew = _bioNew[1];
          var _forgetNew = useState(''); var forgetNew = _forgetNew[0]; var setForgetNew = _forgetNew[1];
          var _draft = useState(null); var prefsDraft = _draft[0]; var setPrefsDraft = _draft[1];
          var _embKey = useState(''); var embKeyInput = _embKey[0]; var setEmbKeyInput = _embKey[1];
          var _drmKey = useState(''); var drmKeyInput = _drmKey[0]; var setDrmKeyInput = _drmKey[1];
          var _busy = useState(false); var busy = _busy[0]; var setBusy = _busy[1];
          var _msg = useState(''); var notice = _msg[0]; var setNotice = _msg[1];
          var _err = useState(''); var error = _err[0]; var setError = _err[1];

          var showOk = function (text) { setError(''); setNotice(text); };
          var showErr = function (e) { setNotice(''); setError(e && e.message ? e.message : String(e)); };

          var loadOverview = useCallback(async function () {
            var d = await apiGet('overview');
            setOverview(d);
            setPrefsDraft(function (prev) { return prev || d.prefs; });
          }, []);

          var loadDossiers = useCallback(async function () {
            var d = await apiGet('dossiers');
            setDossiers(d.items || []);
          }, []);

          var loadUnits = useCallback(async function (t, q) {
            var d = await apiGet('units?tag=' + encodeURIComponent(t || 'ALL') + '&q=' + encodeURIComponent(q || '') + '&limit=120');
            setUnits({ total: d.total || 0, items: d.items || [] });
          }, []);

          var loadSessions = useCallback(async function () {
            var d = await apiGet('sessions');
            setSessions(d.items || []);
          }, []);

          var loadBio = useCallback(async function () {
            var d = await apiGet('bio');
            setBioData({ bioItems: d.bioItems || [], tombstones: d.tombstones || [], seeds: d.seeds || [] });
          }, []);

          useEffect(function () {
            ensureStyles();
            loadOverview().catch(showErr);
          }, [loadOverview]);

          useEffect(function () {
            if (tab === 'dossiers') loadDossiers().catch(showErr);
            if (tab === 'units') loadUnits(tagFilter, unitQ).catch(showErr);
            if (tab === 'sessions') { loadSessions().catch(showErr); loadBio().catch(showErr); }
          }, [tab, loadDossiers, loadUnits, loadSessions, loadBio, tagFilter, unitQ]);

          var openTurns = async function (sid, startTurn) {
            try {
              var d = await apiGet('turns?session_id=' + encodeURIComponent(sid) + '&start_turn=' + Math.max(0, startTurn || 0) + '&end_turn=' + ((startTurn || 0) + 4));
              setTurnsView(d);
            } catch (e) { showErr(e); }
          };

          var openDossier = async function (slug) {
            try {
              var d = await apiGet('dossier?id=' + encodeURIComponent(slug));
              setSelectedDossier(d);
            } catch (e) { showErr(e); }
          };

          var runAction = async function (payload, after) {
            setBusy(true);
            setError('');
            try {
              var d = await apiPost(payload);
              if (d.message) showOk(d.message);
              if (after) await after(d);
              await loadOverview();
            } catch (e) { showErr(e); }
            finally { setBusy(false); }
          };

          var switchBillingMode = function (mode) {
            runAction({ action: 'update_prefs', prefs: { billingMode: mode } }, function (d) {
              setPrefsDraft(d.prefs);
            });
          };

          var renderOverview = function () {
            if (!overview) return h('div', { className: 'pam-muted' }, '正在读取记忆库状态…');
            var c = overview.counts || {};
            var u = overview.usageEstimate || {};
            var isPlan = u.effectiveMode === 'plan_quota';
            var reqMode = u.requestedMode || 'auto';
            var sym = u.symbol || '¥';

            return h(React.Fragment, null,
              h('div', { className: 'pam-grid' },
                h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v' }, c.memoryUnits || 0), h('div', { className: 'pam-kpi-k' }, '记忆单元')),
                h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v' }, c.dossiers || 0), h('div', { className: 'pam-kpi-k' }, '活态档案')),
                h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v' }, fmtNum(c.rawTurns)), h('div', { className: 'pam-kpi-k' }, '原文轮次')),
                h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v' }, c.sessions || 0), h('div', { className: 'pam-kpi-k' }, '总会话（拦截 ' + (c.noiseSkippedSessions || 0) + '）')),
                h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v' }, fmtNum(overview.hotContextChars)), h('div', { className: 'pam-kpi-k' }, '热上下文字符')),
                h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v' }, (c.bioItems || 0) + '/' + (c.tombstones || 0)), h('div', { className: 'pam-kpi-k' }, 'Bio / 墓碑'))
              ),

              h('div', { className: 'pam-card' },
                h('div', { className: 'pam-card-h' },
                  h('div', null,
                    h('div', { className: 'pam-row' },
                      h('h3', { className: 'pam-h3' }, '记忆模块独立消耗'),
                      u.costMeterInstalled
                        ? h('span', { className: 'pam-pill pam-pill-ok' }, '已联动 dsh-cost-meter')
                        : h('span', { className: 'pam-pill' }, '内置多厂商官方参考价')
                    ),
                    h('div', { className: 'pam-muted' }, u.rateLabel || '')
                  ),
                  h('div', { className: 'pam-seg' },
                    h('button', { type: 'button', 'data-active': reqMode === 'auto' ? '1' : '0', disabled: busy, onClick: function () { switchBillingMode('auto'); } }, '自动(Cost)'),
                    h('button', { type: 'button', 'data-active': reqMode === 'official_cny' ? '1' : '0', disabled: busy, onClick: function () { switchBillingMode('official_cny'); } }, '官方定价'),
                    h('button', { type: 'button', 'data-active': reqMode === 'plan_quota' ? '1' : '0', disabled: busy, onClick: function () { switchBillingMode('plan_quota'); } }, '套餐额度')
                  )
                ),
                isPlan
                  ? h(React.Fragment, null,
                      h('div', { className: 'pam-row', style: { alignItems: 'baseline', gap: '12px' } },
                        h('span', { className: 'pam-cost-big' }, '~' + u.estimatedCredits + ' Credits'),
                        u.planMonthlyCredits > 0
                          ? h('span', { className: 'pam-muted' }, '约占 ' + u.planName + '（' + u.planMonthlyCredits + '）的 ' + u.planSharePct + '%')
                          : h('span', { className: 'pam-muted' }, '折合官方谷价 ' + sym + Number(u.estimatedOffPeak || 0).toFixed(2) + ' / 峰价 ' + sym + Number(u.estimatedPeak || 0).toFixed(2)),
                        h('span', { className: 'pam-pill pam-pill-ok' }, '日常聊天 0 额外调用')
                      ),
                      u.planMonthlyCredits > 0
                        ? h('div', { className: 'pam-bar' }, h('div', { className: 'pam-bar-fill', style: { width: Math.min(100, Math.max(0.5, u.planSharePct || 0)) + '%' } }))
                        : null
                    )
                  : h('div', { className: 'pam-row', style: { alignItems: 'baseline', gap: '12px' } },
                      h('span', { className: 'pam-cost-big' }, sym + Number(u.estimatedActive || 0).toFixed(2)),
                      h('span', { className: 'pam-muted' }, '谷价 ' + sym + Number(u.estimatedOffPeak || 0).toFixed(2) + ' · 峰价 ' + sym + Number(u.estimatedPeak || 0).toFixed(2) + ' · 参考额度 ~' + u.estimatedCredits + ' Credits'),
                      h('span', { className: 'pam-pill pam-pill-ok' }, '日常聊天 0 额外调用')
                    ),
                h('div', { className: 'pam-grid' },
                  h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v', style: { fontSize: '16px' } }, u.llmCalls + ' 次'), h('div', { className: 'pam-kpi-k' }, 'LLM 调用（含导入）')),
                  h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v', style: { fontSize: '16px' } }, fmtNum(u.cacheMissTokens)), h('div', { className: 'pam-kpi-k' }, '未命中输入 Token')),
                  h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v', style: { fontSize: '16px' } }, fmtNum(u.cachedInputTokens) + ' (' + u.cacheHitRatePct + '%)'), h('div', { className: 'pam-kpi-k' }, '缓存命中 Token')),
                  h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v', style: { fontSize: '16px' } }, fmtNum(u.outputTokens)), h('div', { className: 'pam-kpi-k' }, '输出 Token')),
                  h('div', { className: 'pam-kpi' }, h('div', { className: 'pam-kpi-v', style: { fontSize: '16px' } }, u.embeddingCalls + ' 次'), h('div', { className: 'pam-kpi-k' }, 'Embedding 调用'))
                ),
                h('div', { className: 'pam-muted' }, u.note || '')
              ),

              h('div', { className: 'pam-card' },
                h('div', { className: 'pam-card-h' },
                  h('h3', { className: 'pam-h3' }, '快捷操作与运行状态'),
                  h('div', { className: 'pam-row' },
                    h('button', { type: 'button', className: 'pam-btn pam-btn-primary', disabled: busy || overview.dreamBusy, onClick: function () { runAction({ action: 'dream' }); } }, overview.dreamBusy ? '整理中…' : '立即整理（Dreaming）'),
                    h('button', { type: 'button', className: 'pam-btn', disabled: busy, onClick: function () { runAction({ action: 'refresh' }); } }, '刷新镜像与缓存'),
                    h('button', { type: 'button', className: 'pam-btn', disabled: busy, onClick: function () { loadOverview().catch(showErr); } }, '刷新状态')
                  )
                ),
                h('div', { className: 'pam-kv' },
                  h('span', { className: 'pam-muted' }, '当前模型路由'), h('span', { className: 'pam-code' }, (overview.activeProvider ? overview.activeProvider + ' / ' : '') + (overview.activeModel || '—')),
                  h('span', { className: 'pam-muted' }, '存储目录'), h('span', { className: 'pam-code' }, overview.storageDir),
                  h('span', { className: 'pam-muted' }, '最近整理时间'), h('span', null, fmtDate(overview.lastDreamAt) + '（待处理会话：' + (c.pendingDreamSessions || 0) + '）'),
                  h('span', { className: 'pam-muted' }, '向量检索引擎'), h('span', null, overview.embeddingProvider || 'none'),
                  h('span', { className: 'pam-muted' }, '隐私边界'), h('span', null, overview.privacyStatus ? overview.privacyStatus.note : '')
                )
              )
            );
          };

          var renderDossiers = function () {
            if (selectedDossier) {
              var d = selectedDossier.dossier;
              var links = selectedDossier.links || [];
              return h('div', { className: 'pam-card' },
                h('div', { className: 'pam-card-h' },
                  h('div', null,
                    h('h3', { className: 'pam-h3' }, d.title + ' '),
                    h('span', { className: 'pam-code' }, d.slug + ' · v' + d.version + ' · 更新于 ' + fmtDate(d.updatedAt))
                  ),
                  h('button', { type: 'button', className: 'pam-btn', onClick: function () { setSelectedDossier(null); } }, '← 返回列表')
                ),
                h('div', null, h('strong', null, '当前定稿：'), h('div', { style: { marginTop: '4px' } }, d.currentState || '（暂无）')),
                (d.metricLocks && d.metricLocks.length)
                  ? h('div', null, h('strong', null, '硬口径锁：'),
                      h('div', { style: { marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '4px' } },
                        d.metricLocks.map(function (m, idx) {
                          return h('div', { key: idx, className: 'pam-item' }, h('strong', null, m.metric + ' = ' + m.value), h('span', { className: 'pam-muted' }, '口径：' + m.scope + (m.denominator ? ' | 分母：' + m.denominator : '')));
                        })))
                  : null,
                (d.timeline && d.timeline.length)
                  ? h('div', null, h('strong', null, '演进时间线：'),
                      h('div', { style: { marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '4px' } },
                        d.timeline.map(function (t, idx) {
                          return h('div', { key: idx, className: 'pam-item' },
                            h('div', { className: 'pam-row' }, h('span', { className: 'pam-pill' }, t.date), t.kind ? h('span', { className: 'pam-pill pam-pill-u' }, t.kind) : null),
                            h('div', null, t.event),
                            t.reason ? h('div', { className: 'pam-muted' }, '原因：' + t.reason) : null
                          );
                        })))
                  : null,
                (d.openGaps && d.openGaps.length)
                  ? h('div', null, h('strong', null, '已知空白 / 待核实：'),
                      d.openGaps.map(function (g, idx) { return h('div', { key: idx, className: 'pam-muted' }, '• ' + g); }))
                  : null,
                links.length
                  ? h('div', null, h('strong', null, '关联档案：'),
                      h('div', { className: 'pam-row', style: { marginTop: '4px' } },
                        links.map(function (l, idx) {
                          return h('button', { key: idx, type: 'button', className: 'pam-btn', onClick: function () { openDossier(l.slug); } }, l.title + '（' + l.relation + '）');
                        })))
                  : null
              );
            }

            return h('div', { className: 'pam-dossier-grid' },
              dossiers.length
                ? dossiers.map(function (d) {
                    return h('button', { key: d.id, type: 'button', className: 'pam-dossier-card', onClick: function () { openDossier(d.slug); } },
                      h('div', { className: 'pam-card-h', style: { width: '100%' } },
                        h('strong', null, d.title),
                        h('span', { className: 'pam-pill' }, 'v' + d.version)
                      ),
                      h('div', { className: 'pam-muted', style: { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, d.currentState || '（暂无摘要）'),
                      h('div', { className: 'pam-row' },
                        h('span', { className: 'pam-muted' }, '口径 ' + d.metricLocksCount),
                        h('span', { className: 'pam-muted' }, '时间线 ' + d.timelineCount),
                        h('span', { className: 'pam-muted' }, '空白 ' + d.openGapsCount)
                      )
                    );
                  })
                : h('div', { className: 'pam-muted' }, '暂无活态档案。')
            );
          };

          var renderUnits = function () {
            return h(React.Fragment, null,
              h('div', { className: 'pam-row' },
                Object.keys(TAG_LABELS).map(function (k) {
                  return h('button', {
                    key: k, type: 'button', className: 'pam-btn' + (tagFilter === k ? ' pam-btn-primary' : ''),
                    onClick: function () { setTagFilter(k); }
                  }, TAG_LABELS[k]);
                })
              ),
              h('div', { className: 'pam-row' },
                h('input', {
                  className: 'pam-input pam-input-grow',
                  placeholder: '按内容关键词过滤记忆单元…',
                  value: unitQ,
                  onChange: function (e) { setUnitQ(e.target.value); }
                }),
                h('span', { className: 'pam-muted' }, '共 ' + units.total + ' 条（展示前 ' + units.items.length + ' 条）')
              ),
              units.items.map(function (u) {
                var firstTurn = (u.turnRefs && u.turnRefs.length) ? u.turnRefs[0] : 0;
                return h('div', { key: u.id, className: 'pam-item' },
                  h('div', { className: 'pam-card-h' },
                    h('div', { className: 'pam-row' },
                      h('span', { className: tagPillClass(u.tag) }, TAG_LABELS[u.tag] || u.tag),
                      h('span', { className: 'pam-pill ' + (u.speaker === 'U' ? 'pam-pill-u' : 'pam-pill-a') }, u.speaker === 'U' ? '我' : '助手'),
                      u.epistemicStatus === 'plan_expired_unverified' ? h('span', { className: 'pam-pill pam-pill-warn' }, '已过期计划') : null,
                      h('span', { className: 'pam-muted' }, fmtDate(u.chatTime))
                    ),
                    h('button', { type: 'button', className: 'pam-btn', onClick: function () { openTurns(u.sessionId, firstTurn); } }, '看原文 [t' + firstTurn + ']')
                  ),
                  h('div', null, u.content)
                );
              })
            );
          };

          var renderSearch = function () {
            var doSearch = async function (e) {
              if (e && e.preventDefault) e.preventDefault();
              if (!searchQ.trim()) return;
              setBusy(true);
              try {
                var d = await apiGet('search?q=' + encodeURIComponent(searchQ.trim()));
                setSearchRes(d);
              } catch (err) { showErr(err); }
              finally { setBusy(false); }
            };
            return h('div', { className: 'pam-card' },
              h('div', { className: 'pam-muted' }, '零模型费用实时测试本地混合检索（FTS5 + 活态档案 1 跳关联 + 原文兜底）。'),
              h('form', { className: 'pam-row', onSubmit: doSearch },
                h('input', {
                  className: 'pam-input pam-input-grow',
                  placeholder: '输入你想查的问题，例如：上次方案取舍 / 项目报价口径 / 性能指标',
                  value: searchQ,
                  onChange: function (e) { setSearchQ(e.target.value); }
                }),
                h('button', { type: 'submit', className: 'pam-btn pam-btn-primary', disabled: busy }, '搜索')
              ),
              searchRes
                ? h(React.Fragment, null,
                    h('div', { className: 'pam-muted' }, '命中 ' + searchRes.count + ' 条' + (searchRes.truncated ? '（已按预算截断）' : '')),
                    h('pre', { className: 'pam-pre' }, searchRes.text || '（无结果）'))
                : null
            );
          };

          var renderSessions = function () {
            return h(React.Fragment, null,
              h('div', { className: 'pam-card' },
                h('h3', { className: 'pam-h3' }, '会话记录与噪音拦截'),
                sessions.map(function (s) {
                  var badge = s.noiseSkipped
                    ? h('span', { className: 'pam-pill pam-pill-ok' }, '噪音拦截（省钱）')
                    : s.distilledAt
                      ? h('span', { className: 'pam-pill pam-pill-u' }, '已提炼')
                      : h('span', { className: 'pam-pill pam-pill-warn' }, '待整理');
                  return h('div', { key: s.id, className: 'pam-item' },
                    h('div', { className: 'pam-card-h' },
                      h('div', { className: 'pam-row' }, h('strong', null, s.title || s.id), badge, h('span', { className: 'pam-pill' }, s.source)),
                      h('button', { type: 'button', className: 'pam-btn', onClick: function () { openTurns(s.id, 0); } }, '看原文')
                    ),
                    h('div', { className: 'pam-muted' }, s.rawTurns + ' 轮原文 · ' + s.memoryUnits + ' 条单元 · ' + fmtDate(s.updatedAt) + (s.workspacePath ? ' · ' + s.workspacePath : ''))
                  );
                })
              ),
              h('div', { className: 'pam-card' },
                h('h3', { className: 'pam-h3' }, '显式记忆（Bio）'),
                h('div', { className: 'pam-row' },
                  h('input', { className: 'pam-input pam-input-grow', placeholder: '手动添加一条明确规则或偏好…', value: bioNew, onChange: function (e) { setBioNew(e.target.value); } }),
                  h('button', { type: 'button', className: 'pam-btn pam-btn-primary', disabled: busy || !bioNew.trim(), onClick: function () { runAction({ action: 'bio_save', content: bioNew }, function () { setBioNew(''); return loadBio(); }); } }, '保存')
                ),
                bioData.bioItems.length
                  ? bioData.bioItems.map(function (b) {
                      return h('div', { key: b.id, className: 'pam-row', style: { justifyContent: 'space-between' } },
                        h('span', null, b.content),
                        h('button', { type: 'button', className: 'pam-btn pam-btn-danger', disabled: busy, onClick: function () { runAction({ action: 'bio_delete', id: b.id }, loadBio); } }, '移除')
                      );
                    })
                  : h('div', { className: 'pam-muted' }, '暂无显式保存的 Bio 条目。')
              ),
              h('div', { className: 'pam-card' },
                h('h3', { className: 'pam-h3' }, '永久遗忘墓碑（防复活）'),
                h('div', { className: 'pam-row' },
                  h('input', { className: 'pam-input pam-input-grow', placeholder: '输入要彻底遗忘并全链路打码的关键词…', value: forgetNew, onChange: function (e) { setForgetNew(e.target.value); } }),
                  h('button', {
                    type: 'button', className: 'pam-btn pam-btn-danger', disabled: busy || !forgetNew.trim(),
                    onClick: function () {
                      if (window.confirm('确定永久遗忘「' + forgetNew.trim() + '」？会写入墓碑并打码匹配原文。')) {
                        runAction({ action: 'forget', pattern: forgetNew.trim() }, function () { setForgetNew(''); return loadBio(); });
                      }
                    }
                  }, '彻底遗忘')
                ),
                bioData.tombstones.length
                  ? bioData.tombstones.map(function (t) {
                      return h('div', { key: t.id, className: 'pam-muted' }, '• ' + t.pattern + '（' + fmtDate(t.createdAt) + '）');
                    })
                  : h('div', { className: 'pam-muted' }, '暂无墓碑记录。')
              )
            );
          };

          var renderSettings = function () {
            if (!prefsDraft) return h('div', { className: 'pam-muted' }, '加载设置中…');
            var setF = function (k, v) { setPrefsDraft(Object.assign({}, prefsDraft, (function () { var o = {}; o[k] = v; return o; })())); };
            var creds = (overview && overview.credentials) || {};
            var embCred = creds.embedding || {};
            var drmCred = creds.dreaming || {};
            var embEnvName = prefsDraft.embeddingApiKeyEnv || 'SILICONFLOW_API_KEY';
            var drmEnvName = prefsDraft.dreamingApiKeyEnv || 'PA_MEMORY_DREAMING_API_KEY';

            return h(React.Fragment, null,
              h('div', { className: 'pam-card' },
                h('h3', { className: 'pam-h3' }, 'Embedding 向量检索与密钥（安全写入 DSH 凭据库）'),
                h('div', { className: 'pam-kv' },
                  h('label', null, 'Embedding 服务'),
                  h('select', {
                    className: 'pam-input', value: prefsDraft.embeddingPreset || 'none',
                    onChange: function (e) {
                      var p = e.target.value;
                      if (p === 'siliconflow_free') {
                        setPrefsDraft(Object.assign({}, prefsDraft, { embeddingPreset: p, embeddingBaseUrl: 'https://api.siliconflow.cn/v1', embeddingModel: 'BAAI/bge-m3', embeddingApiKeyEnv: 'SILICONFLOW_API_KEY' }));
                      } else {
                        setF('embeddingPreset', p);
                      }
                    }
                  },
                    h('option', { value: 'none' }, '关闭（仅中文 FTS5 全文检索，0 费用）'),
                    h('option', { value: 'siliconflow_free' }, '硅基流动免费版（BAAI/bge-m3，推荐）'),
                    h('option', { value: 'custom' }, '自定义 OpenAI 兼容 Embedding 接口')
                  ),

                  prefsDraft.embeddingPreset !== 'none' ? h('label', null, 'Base URL') : null,
                  prefsDraft.embeddingPreset !== 'none' ? h('input', { className: 'pam-input', placeholder: 'https://api.siliconflow.cn/v1', value: prefsDraft.embeddingBaseUrl || '', onChange: function (e) { setF('embeddingBaseUrl', e.target.value); } }) : null,

                  prefsDraft.embeddingPreset !== 'none' ? h('label', null, '模型名') : null,
                  prefsDraft.embeddingPreset !== 'none' ? h('input', { className: 'pam-input', placeholder: 'BAAI/bge-m3（注意不要填收费的 Pro/ 版本）', value: prefsDraft.embeddingModel || '', onChange: function (e) { setF('embeddingModel', e.target.value); } }) : null,

                  prefsDraft.embeddingPreset !== 'none' ? h('label', null, '凭据名（Ref）') : null,
                  prefsDraft.embeddingPreset !== 'none' ? h('input', { className: 'pam-input', placeholder: 'SILICONFLOW_API_KEY', value: embEnvName, onChange: function (e) { setF('embeddingApiKeyEnv', e.target.value.toUpperCase()); } }) : null,

                  prefsDraft.embeddingPreset !== 'none' ? h('label', null, 'API Key') : null,
                  prefsDraft.embeddingPreset !== 'none'
                    ? h('div', { className: 'pam-row' },
                        h('input', { className: 'pam-input pam-input-grow', type: 'password', placeholder: embCred.configured ? ('已配置 ' + embCred.masked + '（留空不改）') : '粘贴 sk-... 保存到 ~/.dsh/.credentials.yaml', value: embKeyInput, onChange: function (e) { setEmbKeyInput(e.target.value); } }),
                        h('button', { type: 'button', className: 'pam-btn pam-btn-primary', disabled: busy || !embKeyInput.trim(), onClick: function () { runAction({ action: 'save_key', envName: embEnvName, secret: embKeyInput }, function () { setEmbKeyInput(''); }); } }, '保存密钥'),
                        embCred.configured ? h('button', { type: 'button', className: 'pam-btn pam-btn-danger', disabled: busy, onClick: function () { runAction({ action: 'delete_key', envName: embEnvName }); } }, '清除') : null,
                        h('button', { type: 'button', className: 'pam-btn', disabled: busy, onClick: function () { runAction({ action: 'update_prefs', prefs: prefsDraft }).then(function () { return runAction({ action: 'test_embedding' }); }); } }, '测试连接')
                      )
                    : null
                ),
                h('div', { className: 'pam-muted' }, '密钥只写入 DSH 原生凭据库 ~/.dsh/.credentials.yaml，前端永远只回显脱敏摘要，不会写入明文到 ui-prefs.json。')
              ),

              h('div', { className: 'pam-card' },
                h('h3', { className: 'pam-h3' }, '独立后台整理模型（可选，留空跟随 DSH 默认模型）'),
                h('div', { className: 'pam-kv' },
                  h('label', null, 'Base URL'),
                  h('input', { className: 'pam-input', placeholder: '留空使用宿主默认模型（如 https://api.deepseek.com/v1）', value: prefsDraft.dreamingBaseUrl || '', onChange: function (e) { setF('dreamingBaseUrl', e.target.value); } }),

                  h('label', null, '模型 ID'),
                  h('input', { className: 'pam-input', placeholder: '留空跟随宿主默认（如 deepseek-chat / qwen-plus）', value: prefsDraft.dreamingModel || '', onChange: function (e) { setF('dreamingModel', e.target.value); } }),

                  h('label', null, '凭据名（Ref）'),
                  h('input', { className: 'pam-input', placeholder: 'PA_MEMORY_DREAMING_API_KEY', value: drmEnvName, onChange: function (e) { setF('dreamingApiKeyEnv', e.target.value.toUpperCase()); } }),

                  h('label', null, 'API Key'),
                  h('div', { className: 'pam-row' },
                    h('input', { className: 'pam-input pam-input-grow', type: 'password', placeholder: drmCred.configured ? ('已配置 ' + drmCred.masked + '（留空不改）') : '仅使用独立接口时需要填写', value: drmKeyInput, onChange: function (e) { setDrmKeyInput(e.target.value); } }),
                    h('button', { type: 'button', className: 'pam-btn pam-btn-primary', disabled: busy || !drmKeyInput.trim(), onClick: function () { runAction({ action: 'save_key', envName: drmEnvName, secret: drmKeyInput }, function () { setDrmKeyInput(''); }); } }, '保存密钥'),
                    drmCred.configured ? h('button', { type: 'button', className: 'pam-btn pam-btn-danger', disabled: busy, onClick: function () { runAction({ action: 'delete_key', envName: drmEnvName }); } }, '清除') : null
                  )
                )
              ),

              h('div', { className: 'pam-card' },
                h('h3', { className: 'pam-h3' }, '费用联动与记忆运行参数'),
                h('div', { className: 'pam-kv' },
                  h('label', null, '空闲自动整理 Dreaming'),
                  h('label', { className: 'pam-row' }, h('input', { type: 'checkbox', checked: Boolean(prefsDraft.autoDreamEnabled), onChange: function (e) { setF('autoDreamEnabled', e.target.checked); } }), '停聊后自动后台提炼（先过 0 Token 噪音闸门）'),

                  h('label', null, '空闲触发阈值（分钟）'),
                  h('input', { className: 'pam-input pam-input-sm', type: 'number', min: 1, max: 180, value: prefsDraft.autoDreamIdleMinutes, onChange: function (e) { setF('autoDreamIdleMinutes', Number(e.target.value)); } }),

                  h('label', null, '默认费用展示模式'),
                  h('select', { className: 'pam-input', value: prefsDraft.billingMode, onChange: function (e) { setF('billingMode', e.target.value); } },
                    h('option', { value: 'auto' }, '自动（联动 dsh-cost-meter 当前设置与套餐，推荐）'),
                    h('option', { value: 'official_cny' }, '官方定价换算（按当前模型厂商）'),
                    h('option', { value: 'plan_quota' }, '套餐额度模式（Credits）')
                  ),

                  h('label', null, '官方定价峰谷档位'),
                  h('select', { className: 'pam-input', value: prefsDraft.priceTier, onChange: function (e) { setF('priceTier', e.target.value); } },
                    h('option', { value: 'auto' }, '自动按当前时段（对齐 dsh-cost-meter）'),
                    h('option', { value: 'off_peak' }, '固定按空闲谷价'),
                    h('option', { value: 'peak' }, '固定按高峰价')
                  ),

                  h('label', null, '自定义套餐名（可选）'),
                  h('input', { className: 'pam-input', placeholder: '留空自动从 dsh-cost-meter / Provider 识别', value: prefsDraft.planName || '', onChange: function (e) { setF('planName', e.target.value); } }),

                  h('label', null, '套餐总额度（可选）'),
                  h('input', { className: 'pam-input pam-input-sm', type: 'number', min: 0, placeholder: '0=自动', value: prefsDraft.planMonthlyCredits, onChange: function (e) { setF('planMonthlyCredits', Number(e.target.value)); } }),

                  h('label', null, '自定义单价（每 1M）'),
                  h('div', { className: 'pam-row' },
                    h('input', { className: 'pam-input pam-input-sm', type: 'number', step: '0.01', min: 0, placeholder: '未命中', value: prefsDraft.customInputCnyPerM, onChange: function (e) { setF('customInputCnyPerM', Number(e.target.value)); } }),
                    h('input', { className: 'pam-input pam-input-sm', type: 'number', step: '0.01', min: 0, placeholder: '缓存命中', value: prefsDraft.customCacheHitCnyPerM, onChange: function (e) { setF('customCacheHitCnyPerM', Number(e.target.value)); } }),
                    h('input', { className: 'pam-input pam-input-sm', type: 'number', step: '0.1', min: 0, placeholder: '输出', value: prefsDraft.customOutputCnyPerM, onChange: function (e) { setF('customOutputCnyPerM', Number(e.target.value)); } }),
                    h('span', { className: 'pam-muted' }, '全填 0 跟随 Cost / 官方价')
                  ),

                  h('label', null, '近期原话窗口（天）'),
                  h('input', { className: 'pam-input pam-input-sm', type: 'number', min: 1, max: 90, value: prefsDraft.recentWindowDays, onChange: function (e) { setF('recentWindowDays', Number(e.target.value)); } }),

                  h('label', null, '热上下文画像上限'),
                  h('input', { className: 'pam-input pam-input-sm', type: 'number', min: 500, max: 20000, step: 500, value: prefsDraft.coreProfileMaxChars, onChange: function (e) { setF('coreProfileMaxChars', Number(e.target.value)); } })
                ),
                h('div', { className: 'pam-row' },
                  h('button', { type: 'button', className: 'pam-btn pam-btn-primary', disabled: busy, onClick: function () { runAction({ action: 'update_prefs', prefs: prefsDraft }, function (d) { setPrefsDraft(d.prefs); }); } }, '保存设置')
                ),
                h('div', { className: 'pam-note' }, '隐私分级与本地出境前自动脱敏按计划在下一阶段补齐；当前已支持永久遗忘墓碑（对话直说 / 斜杠命令 / 本页「会话 / 遗忘」）。')
              )
            );
          };

          var tabs = [
            ['overview', '总览与费用'],
            ['dossiers', '活态档案'],
            ['units', '记忆明细'],
            ['search', '检索测试'],
            ['sessions', '会话 / 遗忘'],
            ['settings', '设置']
          ];

          return h('div', { className: 'pam-root' },
            h('div', { className: 'pam-head' },
              h('div', { className: 'pam-title-box' },
                h('div', { className: 'pam-badge' }, iconLayers()),
                h('div', null,
                  h('h2', { className: 'pam-title' }, '长期记忆'),
                  h('p', { className: 'pam-sub' }, '跨对话记忆浏览器 · 独立费用/额度统计 · 白盒可控')
                )
              ),
                h('span', { className: 'pam-pill pam-pill-ok' }, 'v0.2.2 · 本地 SQLite')
            ),
            h('div', { className: 'pam-tabs' },
              tabs.map(function (pair) {
                return h('button', {
                  key: pair[0], type: 'button', className: 'pam-tab',
                  'data-active': tab === pair[0] ? '1' : '0',
                  onClick: function () { setTab(pair[0]); setSelectedDossier(null); }
                }, pair[1]);
              })
            ),
            notice ? h('div', { className: 'pam-msg' }, notice) : null,
            error ? h('div', { className: 'pam-err' }, error) : null,
            tab === 'overview' ? renderOverview() : null,
            tab === 'dossiers' ? renderDossiers() : null,
            tab === 'units' ? renderUnits() : null,
            tab === 'search' ? renderSearch() : null,
            tab === 'sessions' ? renderSessions() : null,
            tab === 'settings' ? renderSettings() : null,
            turnsView
              ? h('div', { className: 'pam-card' },
                  h('div', { className: 'pam-card-h' },
                    h('strong', null, '逐字原文 · ' + turnsView.sessionId + ' [' + turnsView.start + '..' + turnsView.end + ']'),
                    h('div', { className: 'pam-row' },
                      turnsView.start > 0 ? h('button', { type: 'button', className: 'pam-btn', onClick: function () { openTurns(turnsView.sessionId, Math.max(0, turnsView.start - 5)); } }, '← 上一页') : null,
                      turnsView.truncated ? h('button', { type: 'button', className: 'pam-btn', onClick: function () { openTurns(turnsView.sessionId, turnsView.end + 1); } }, '下一页 →') : null,
                      h('button', { type: 'button', className: 'pam-btn', onClick: function () { setTurnsView(null); } }, '关闭')
                    )
                  ),
                  h('pre', { className: 'pam-pre' }, turnsView.text)
                )
              : null
          );
        }

        exports.inject = ['slots'];
        exports.apply = function apply(ctx) {
          ensureStyles();
          var slotDispose = null;
          try {
            if (ctx.slots && typeof ctx.slots.inject === 'function') {
              slotDispose = ctx.slots.inject('settings.section', function () {
                return ctx.slots.register({
                  name: 'settings.section',
                  id: 'dsh-pa-memory',
                  order: 35,
                  label: function () { return '长期记忆'; }
                }, Panel);
              });
            }
          } catch (err) {
            try { console.warn('[dsh-pa-memory] settings.section register failed:', err); } catch (e) {}
          }
          return function () {
            try { if (typeof slotDispose === 'function') slotDispose(); } catch (e) {}
            try {
              var tag = document.querySelector('style[data-plugin-css="' + STYLE_ID + '"]');
              if (tag) tag.remove();
            } catch (e) {}
          };
        };

        return module.exports;
      }
    });
  } catch (err) {
    try { console.warn('[dsh-pa-memory] client registration skipped:', err); } catch (e) {}
  }
})();

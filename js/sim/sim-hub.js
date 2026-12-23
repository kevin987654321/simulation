// AcornTrade｜AI 策略推演實驗室：三合一分頁、共用設定、AI 特效
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。
/* ═══ AI 策略推演實驗室：三合一分頁、共用設定、AI 特效 ═══ */
(function initSimHub() {
  try {
    const $ = (id) => document.getElementById(id);
    const TABS = ['gap', 'relay', 'swing'];
    const PANE = { gap: 'sim-wrap', relay: 'msr-wrap', swing: 'swg-wrap' };
    const NAV = { gap: 'menu-item-sim-gap', relay: 'menu-item-sim-relay', swing: 'menu-item-sim-swing' };
    const view = $('view-sim-hub');
    if (!view) return;

    /* ── 共用設定列：把「開盤方向」面板上的欄位整組搬進來（id 與事件不變） ── */
    const shared = $('hub-shared-grid');
    const mv = (el, cls) => { if (el && shared) { if (cls) el.classList.add(cls); shared.appendChild(el); } };
    const tickerDiv = $('sim-ticker-wrapper') && $('sim-ticker-wrapper').parentElement;
    mv(tickerDiv);
    mv($('sim-start') && $('sim-start').closest('.sim-grid2'));
    mv($('sim-kline-mode') && $('sim-kline-mode').parentElement, 'hub-wide');
    mv($('sim-nbars') && $('sim-nbars').parentElement);
    mv($('sim-mode') && $('sim-mode').parentElement);
    mv($('sim-fee-on') && $('sim-fee-on').parentElement, 'hub-wide');

    /* ── 其他兩個面板的重複欄位隱藏（欄位仍在，引擎照常讀取，由共用值自動同步） ── */
    const hide = (el) => { if (el) el.classList.add('hub-dup'); };
    hide($('msr-start') && $('msr-start').closest('.sim-grid2'));
    hide($('msr-kline-mode') && $('msr-kline-mode').parentElement);
    const mh = $('msr-start') && $('msr-start').closest('.sim-grid2');
    if (mh && mh.nextElementSibling && /58 天內/.test(mh.nextElementSibling.innerText || mh.nextElementSibling.textContent)) hide(mh.nextElementSibling);
    hide($('msr-nbars') && $('msr-nbars').closest('.sim-grid2'));
    hide($('msr-fee-on') && $('msr-fee-on').parentElement);
    const swgG = $('swg-ticker') && $('swg-ticker').closest('.sim-grid2');
    hide(swgG);
    const swgD = $('swg-start') && $('swg-start').closest('.sim-grid2');
    hide(swgD);
    if (swgD && swgD.nextElementSibling) hide(swgD.nextElementSibling);
    hide($('swg-mode') && $('swg-mode').parentElement);
    hide($('swg-fee-on') && $('swg-fee-on').closest('label'));
    const sync = document.querySelector('#swg-main-panel button[onclick="swgSyncFromTop()"]');
    hide(sync);

    /* ── 共用值同步：來源為搬進共用列的欄位 ── */
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const last = {};
    const setV = (id, v) => { const e = $(id); if (e && e.value !== v) e.value = v; };
    function push(force) {
      const cur = {
        ticker: (val('sim-ticker') || '').trim().toUpperCase(), start: val('sim-start'), end: val('sim-end'),
        kline: val('sim-kline-mode'), mode: val('sim-mode'), nbars: val('sim-nbars'),
        fee: $('sim-fee-on') ? $('sim-fee-on').checked : true
      };
      const ch = (k) => force || last[k] !== cur[k];
      if (ch('ticker') && cur.ticker) { setV('swg-ticker', cur.ticker); try { swgSyncMarketUI(); } catch (e) {} }
      if (ch('start')) { setV('msr-start', cur.start); setV('swg-start', cur.start); }
      if (ch('end')) { setV('msr-end', cur.end); setV('swg-end', cur.end); }
      if (ch('kline')) {
        setV('msr-kline-mode', cur.kline); setV('swg-kline-mode', cur.kline);
        try { simOnKlineModeChange('msr'); } catch (e) {}
      }
      if (ch('mode')) { setV('msr-mode', cur.mode); setV('swg-mode', cur.mode); try { swgSyncMarketUI(); } catch (e) {} }
      if (ch('nbars')) setV('msr-nbars', cur.nbars);
      if (ch('fee')) { if ($('msr-fee-on')) $('msr-fee-on').checked = cur.fee; if ($('swg-fee-on')) $('swg-fee-on').checked = cur.fee; }
      Object.assign(last, cur);
    }
    push(true);
    setInterval(() => { try { push(false); } catch (e) {} }, 300);
    window.hubPushShared = () => push(true);

    /* ── 分頁 ── */
    let cur = 'gap';
    function setTab(t) {
      if (!TABS.includes(t)) t = 'gap';
      cur = t;
      TABS.forEach((k, i) => {
        const p = $(PANE[k]); if (p) p.classList.toggle('on', k === t);
        const b = $('hub-tab-' + k); if (b) b.classList.toggle('on', k === t);
        if (k === t) { const ind = $('hub-ind'); if (ind) ind.style.transform = 'translateX(' + (i * 100) + '%)'; }
      });
      if (view.classList.contains('active')) {
        document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
        if ($(NAV[t])) $(NAV[t]).classList.add('active');
      }
      try { localStorage.setItem('acorn_sim_hub_tab', t); } catch (e) {}
    }
    window.hubSetTab = (t) => { setTab(t); };
    window.openSimHub = function (t, el) {
      setTab(t);
      switchView('view-sim-hub', el || $(NAV[t]));
    };
    TABS.forEach(k => { const b = $('hub-tab-' + k); if (b) b.addEventListener('click', () => { setTab(k); const n = $(NAV[k]); if (n) { document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active')); n.classList.add('active'); } }); });
    let saved = 'gap'; try { saved = localStorage.getItem('acorn_sim_hub_tab') || 'gap'; } catch (e) {}
    setTab(saved);

    /* ── 推演中：原有版面內的低調狀態列（無覆蓋視窗） ── */
    const STAGES = {
      gap: ['建立報酬張量', '掃描買賣時間組合', 'Pareto 剪枝', '高原穩定性檢驗', '拆分最佳波段', '排序最優解'],
      relay: ['載入多檔日內走勢', '建立資金運用節點', 'DAG 束搜尋', '評估換股組合', '逐日回測', '排序最優排程'],
      swing: ['偵測箱體與轉折', '向量化尋優', '往前推演應證', '穩定性檢驗', '計算獲利因子', '排序最優波段']
    };
    const BTN = { gap: 'sim-opt-btn', relay: 'msr-run-btn', swing: 'swg-opt-btn' };
    let stTimer = 0, curStatus = null;
    function showAI(tab) {
      const btn = $(BTN[tab]); if (!btn) return;
      btn.classList.add('ai-running');
      let st = btn.nextElementSibling;
      if (!st || !st.classList.contains('ai-status')) { st = document.createElement('div'); st.className = 'ai-status'; btn.insertAdjacentElement('afterend', st); }
      const arr = STAGES[tab]; let i = 0; st.textContent = arr[0]; st.classList.add('on'); curStatus = st;
      clearInterval(stTimer); stTimer = setInterval(() => { i = (i + 1) % arr.length; st.textContent = arr[i]; }, 1100);
    }
    function hideAI(tab) {
      clearInterval(stTimer);
      const btn = $(BTN[tab]); if (btn) btn.classList.remove('ai-running');
      if (curStatus) curStatus.classList.remove('on');
    }

    function reveal(tab) {
      let items = [];
      if (tab === 'gap') items = $('sim-opt-board') ? Array.from($('sim-opt-board').children) : [];
      if (tab === 'swing') items = $('swg-opt-board') ? Array.from($('swg-opt-board').children) : [];
      if (tab === 'relay') items = Array.from(document.querySelectorAll('#msr-result .msr-rank-card'));
      items.forEach((el, i) => {
        el.classList.remove('ai-reveal', 'ai-top'); void el.offsetWidth;
        el.style.animationDelay = (i * 70) + 'ms'; el.classList.add('ai-reveal');
        if (i === 0 && !/暫無|沒有|無符合/.test(el.textContent || '')) el.classList.add('ai-top');
      });
    }
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const ERR = { gap: 'sim-error', relay: 'msr-error', swing: 'swg-error' };
    function wrap(name, tab) {
      const o = window[name]; if (typeof o !== 'function' || o._ai) return;
      const f = async function () {
        if (Array.isArray(arguments[0])) return o.apply(this, arguments);
        const t = Date.now(); showAI(tab);
        try { return await o.apply(this, arguments); }
        finally {
          const er = $(ERR[tab]); const bad = er && er.style.display !== 'none' && er.textContent.trim();
          hideAI(tab); if (!bad) reveal(tab);
        }
      };
      f._ai = true; window[name] = f;
    }
    wrap('runOpenOptimizer', 'gap'); wrap('runMultiStockRelayOptimizer', 'relay'); wrap('runSwingOptimizer', 'swing');
    ['sim-opt-btn', 'msr-run-btn', 'swg-opt-btn'].forEach(id => { const b = $(id); if (b) b.classList.add('ai-btn'); });
  } catch (e) { console.error('initSimHub', e); }
})();

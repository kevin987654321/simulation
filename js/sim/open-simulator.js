// AcornTrade｜開盤方向策略模擬器（基本版）：參數、預設集、標的選擇
// 自 index.html 拆出的傳統 <script>（非 ES module），與其他檔案共用全域作用域；載入順序見 index.html。

    // ============================================================
    // 🧪 開盤方向策略模擬器：開盤價高於／低於昨收，各自設定當天買進、賣出時間，回測損益%
    // 以 Yahoo 5 分鐘 K 線（約最近 60 天）；日界線與時間皆用該市場當地時間（meta.gmtoffset）
    // ============================================================
    let simChart = null;
    // ---- 幅度規則（tiers）與配置儲存 ----
    let simTierSeq = 0; const simTierIds = [];
    const SIM_PRESET_KEY = 'SIM_STRATEGY_PRESETS';
    function simFieldHTML(prefix, w, defTime, dh, dm) {
        const i = `sim-${prefix}-${w}`;
        return `<div><div class="sim-lbl" id="${i}-lbl"></div><div class="sim-clock" id="${i}-clk"><input type="text" id="${i}-ch" value="${defTime.slice(0, 2)}" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>:</span><input type="text" id="${i}-cm" value="${defTime.slice(3, 5)}" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"></div>
            <div class="sim-offset" id="${i}-off" style="display:none;"><input type="text" id="${i}-h" value="${dh}" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>時</span><input type="text" id="${i}-m" value="${dm}" data-maxlen="2" class="sim-in mobile-num" onfocus="this.select()" inputmode="numeric"><span>分</span></div></div>`;
    }
    function simAddTier(d) {
        d = d || {};
        const n = ++simTierSeq, id = 't' + n; simTierIds.push(id);
        const box = document.createElement('div'); box.className = 'sim-card'; box.id = `sim-tier-${id}`;
        box.innerHTML = `
            <div class="sim-grid2" style="margin-bottom:8px;">
                <div><div class="sim-lbl">幅度從（%）≥</div><input type="text" id="sim-${id}-th" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="${d.th ?? 3}" inputmode="decimal"></div>
                <div><div class="sim-lbl">到（%）＜（空白＝不設上限）</div><input type="text" id="sim-${id}-to" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="${d.to ?? ''}" placeholder="不限" inputmode="decimal"></div>
            </div>
            <div style="display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; align-items:end; margin-bottom:8px;">
                <div><div class="sim-lbl">方向</div><select id="sim-${id}-dir" class="sim-in" style="padding:0 6px;"><option value="both">漲跌皆可</option><option value="up">只限開漲</option><option value="down">只限開跌</option></select></div>
                <button type="button" onclick="simRemoveTier('${id}')" class="sim-in" style="width:40px; padding:0; cursor:pointer; color:var(--color-sell);" title="刪除這組"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <label style="font-size:11px; color:#aaa; display:flex; align-items:center; gap:6px; margin-bottom:8px;"><input type="checkbox" id="sim-${id}-on" checked> 符合時要交易（取消勾選＝這種日子空手）</label>
            <div class="sim-grid2">${simFieldHTML(id, 'buy', '09:05', 0, 5)}${simFieldHTML(id, 'sell', '13:20', 5, 30)}</div>`;
        document.getElementById('sim-tiers').appendChild(box);
        if (window.setupMobileNumInput) box.querySelectorAll('.mobile-num').forEach(window.setupMobileNumInput);
        document.getElementById(`sim-${id}-dir`).value = d.dir || 'both';
        if (d.on === false) document.getElementById(`sim-${id}-on`).checked = false;
        simWriteRule(id, d);
        document.getElementById('sim-tier-count').innerText = `（${simTierIds.length} 組）`;
        simSyncMarket();
        return id;
    }
    function simRemoveTier(id) {
        const i = simTierIds.indexOf(id); if (i >= 0) simTierIds.splice(i, 1);
        const el = document.getElementById(`sim-tier-${id}`); if (el) el.remove();
        document.getElementById('sim-tier-count').innerText = `（${simTierIds.length} 組）`;
    }
    function simClearTiers() { [...simTierIds].forEach(simRemoveTier); }
    window.simAddTier = simAddTier; window.simRemoveTier = simRemoveTier;
    let simBlSeq = 0; const simBlIds = [];
    function simAddBl(d) {
        d = d || {};
        const id = 'b' + (++simBlSeq); simBlIds.push(id);
        const box = document.createElement('div'); box.className = 'sim-card'; box.id = `sim-bl-${id}`;
        box.innerHTML = `
            <div class="sim-grid2" style="margin-bottom:8px;">
                <div><div class="sim-lbl">幅度從（%）≥</div><input type="text" id="sim-${id}-th" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="${d.th ?? 5}" inputmode="decimal"></div>
                <div><div class="sim-lbl">到（%）＜（空白＝不設上限）</div><input type="text" id="sim-${id}-to" class="sim-in mobile-num" data-decimal="true" onfocus="this.select()" value="${d.to ?? ''}" placeholder="不限" inputmode="decimal"></div>
            </div>
            <div style="display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; align-items:end;">
                <div><div class="sim-lbl">方向</div><select id="sim-${id}-dir" class="sim-in" style="padding:0 6px;"><option value="both">漲跌皆可</option><option value="up">只限開漲</option><option value="down">只限開跌</option></select></div>
                <button type="button" onclick="simRemoveBl('${id}')" class="sim-in" style="width:40px; padding:0; cursor:pointer; color:var(--color-sell);" title="刪除這組"><i class="fa-solid fa-xmark"></i></button>
            </div>`;
        document.getElementById('sim-bls').appendChild(box);
        if (window.setupMobileNumInput) box.querySelectorAll('.mobile-num').forEach(window.setupMobileNumInput);
        document.getElementById(`sim-${id}-dir`).value = d.dir || 'both';
        document.getElementById('sim-bl-count').innerText = `（${simBlIds.length} 組）`;
    }
    function simRemoveBl(id) {
        const i = simBlIds.indexOf(id); if (i >= 0) simBlIds.splice(i, 1);
        const el = document.getElementById(`sim-bl-${id}`); if (el) el.remove();
        document.getElementById('sim-bl-count').innerText = `（${simBlIds.length} 組）`;
    }
    function simClearBls() { [...simBlIds].forEach(simRemoveBl); }
    window.simAddBl = simAddBl; window.simRemoveBl = simRemoveBl;
    const SIM_RULE_FIELDS = ['buy-ch', 'buy-cm', 'buy-h', 'buy-m', 'sell-ch', 'sell-cm', 'sell-h', 'sell-m'];
    function simReadRule(prefix) { const r = { on: document.getElementById(`sim-${prefix}-on`).checked }; SIM_RULE_FIELDS.forEach(f => { r[f] = document.getElementById(`sim-${prefix}-${f}`).value; }); return r; }
    function simWriteRule(prefix, r) { if (!r) return;
        for (const w of ['buy', 'sell']) if (typeof r[w] === 'string' && /^\d{1,2}:\d{2}/.test(r[w])) { r[w + '-ch'] = r[w].slice(0, 2); r[w + '-cm'] = r[w].slice(3, 5); } if (r.on !== undefined) document.getElementById(`sim-${prefix}-on`).checked = !!r.on; SIM_RULE_FIELDS.forEach(f => { if (r[f] !== undefined && r[f] !== null) document.getElementById(`sim-${prefix}-${f}`).value = r[f]; }); }
    function simGetConfig() {
        return { ticker: document.getElementById('sim-ticker').value, start: document.getElementById('sim-start').value, end: document.getElementById('sim-end').value,
            nbars: document.getElementById('sim-nbars').value, mode: document.getElementById('sim-mode').value, shares: document.getElementById('sim-shares').value, fee: document.getElementById('sim-fee-on').checked,
            tp: { on: document.getElementById('sim-tp-on').checked, min: document.getElementById('sim-tp-min').value, pct: document.getElementById('sim-tp-pct').value },
            up: simReadRule('up'), down: simReadRule('down'),
            tiers: simTierIds.map(id => ({ ...simReadRule(id), th: document.getElementById(`sim-${id}-th`).value, to: document.getElementById(`sim-${id}-to`).value, dir: document.getElementById(`sim-${id}-dir`).value })),
            blacklist: simBlIds.map(id => ({ th: document.getElementById(`sim-${id}-th`).value, to: document.getElementById(`sim-${id}-to`).value, dir: document.getElementById(`sim-${id}-dir`).value })) };
    }
    function simApplyConfig(c) {
        document.getElementById('sim-ticker').value = c.ticker || ''; if (c.start) document.getElementById('sim-start').value = c.start; if (c.end) document.getElementById('sim-end').value = c.end;
        document.getElementById('sim-nbars').value = c.nbars || '0'; document.getElementById('sim-mode').value = c.mode || 'daytrade'; document.getElementById('sim-shares').value = c.shares || '';
        document.getElementById('sim-fee-on').checked = c.fee !== false;
        { const tpc = c.tp || {}; document.getElementById('sim-tp-on').checked = !!tpc.on; document.getElementById('sim-tp-min').value = tpc.min || '30'; document.getElementById('sim-tp-pct').value = tpc.pct || '1.0'; }
        simWriteRule('up', c.up); simWriteRule('down', c.down);
        simClearTiers(); (c.tiers || []).forEach(t => simAddTier(t));
        if ((c.tiers || []).length) document.getElementById('sim-adv').open = true;
        simClearBls(); (c.blacklist || []).forEach(b => simAddBl(b));
        if ((c.blacklist || []).length) document.getElementById('sim-bl').open = true;
        simSetMode();
    }
    function simLoadPresets() { try { return JSON.parse(localStorage.getItem(SIM_PRESET_KEY) || '{}') || {}; } catch (e) { return {}; } }
    function simRefreshPresetList(sel) {
        const all = simLoadPresets(), el = document.getElementById('sim-preset-select'), names = Object.keys(all);
        el.innerHTML = names.length ? names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('') : '<option value="">（尚無已存配置）</option>';
        if (sel && names.includes(sel)) el.value = sel;
    }
    let simLastPresetName = '';
    function simSavePreset() {
        const all = simLoadPresets();
        const name = (prompt('請輸入配置名稱：', simLastPresetName || ((document.getElementById('sim-ticker').value || '').trim().toUpperCase() + ' 策略').trim()) || '').trim();
        if (!name) return;
        if (all[name] && !confirm(`已有名為「${name}」的配置，要覆蓋嗎？`)) return;
        all[name] = simGetConfig();
        try { localStorage.setItem(SIM_PRESET_KEY, JSON.stringify(all)); } catch (e) { alert('儲存失敗（瀏覽器可能封鎖了儲存空間）'); return; }
        simLastPresetName = name; simRefreshPresetList(name);
    }
    function simLoadPreset() {
        const name = document.getElementById('sim-preset-select').value, c = simLoadPresets()[name];
        if (!c) { alert('沒有可載入的配置'); return; }
        simApplyConfig(c); simLastPresetName = name;
    }
    function simDeletePreset() {
        const name = document.getElementById('sim-preset-select').value, all = simLoadPresets();
        if (!all[name] || !confirm(`確定要刪除配置「${name}」嗎？`)) return;
        delete all[name]; try { localStorage.setItem(SIM_PRESET_KEY, JSON.stringify(all)); } catch (e) {}
        simRefreshPresetList();
    }
    window.simSavePreset = simSavePreset; window.simLoadPreset = simLoadPreset; window.simDeletePreset = simDeletePreset;

    // 台股（含 .TW/.TWO 或純數字）填當地時間；其他市場（美股等有冬夏令）改填「開盤後幾小時幾分」
    function simIsTW(t) { t = (t || '').trim().toUpperCase(); return /\.(TW|TWO)$/.test(t) || /^\d{4,6}[A-Z]?$/.test(t); }
    function simSyncMarket() {
        const hold = document.getElementById('sim-mode').value === 'holding', raw = document.getElementById('sim-ticker').value, off = !!raw.trim() && !simIsTW(raw);
        for (const side of ['up', 'down', ...simTierIds]) for (const w of ['buy', 'sell']) {
            const id = `sim-${side}-${w}`;
            document.getElementById(id + '-clk').style.display = off ? 'none' : 'grid';
            document.getElementById(id + '-off').style.display = off ? 'grid' : 'none';
            document.getElementById(id + '-lbl').innerText = (w === 'buy' ? (hold ? '先賣出' : '買進') : (hold ? '後買回' : '賣出')) + (off ? '（開盤後）' : '（當地時間）');
        }
    }
    function simSetMode() {
        const hold = document.getElementById('sim-mode').value === 'holding';
        document.getElementById('sim-shares-wrap').style.display = hold ? 'block' : 'none';
        simSyncMarket();
        if (hold) simFillHolding();
    }
    function simFillHolding() { // 若該代號目前真的有持股，順手帶入股數
        try { const t = (document.getElementById('sim-ticker').value || '').trim().toUpperCase(), inp = document.getElementById('sim-shares');
            const k = t && Object.keys(state.holdings || {}).find(x => x === t || x.replace(/\.(TW|TWO)$/i, '') === t); if (k) inp.value = state.holdings[k].shares; } catch (e) {}
    }
    window.simSetMode = simSetMode;
    // 代號欄：與「即時報價與下單」同款（最近選過／已釘選／Yahoo 即時搜尋）
    function renderSimTickerLists() {
        const recent = (state.recentTickers || []), pinned = (state.cardTickers || []);
        const row = (t, tag, c) => `<div class="dropdown-item" onclick="selectSimTicker('${t}')"><span style="font-weight:bold; color:${c}">${escapeHtml(t)}</span><span style="color:#888; font-size:11px;">${tag}</span></div>`;
        document.getElementById('sim-recent-list').innerHTML = recent.map(t => row(t, '最近選取', 'var(--color-buy)')).join('');
        document.getElementById('sim-pinned-list').innerHTML = pinned.map(t => row(t, '已釘選', 'var(--color-acc)')).join('');
        for (const [k, arr] of [['recent', recent], ['pinned', pinned]]) { const d = arr.length ? 'block' : 'none'; document.getElementById(`sim-${k}-title`).style.display = d; document.getElementById(`sim-${k}-list`).style.display = d; }
    }
    function toggleSimTickerDropdown() { renderSimTickerLists(); document.getElementById('sim-ticker-dropdown').classList.toggle('show'); }
    function selectSimTicker(t) {
        document.getElementById('sim-ticker').value = t;
        document.getElementById('sim-ticker-dropdown').classList.remove('show');
        simSyncMarket(); if (document.getElementById('sim-mode').value === 'holding') simFillHolding();
    }
    window.toggleSimTickerDropdown = toggleSimTickerDropdown; window.selectSimTicker = selectSimTicker;
    (function simInitTickerSearch() {
        const inp = document.getElementById('sim-ticker'); if (!inp) return;
        let timer = null;
        inp.addEventListener('input', (e) => {
            simSyncMarket();
            const query = e.target.value.trim().toUpperCase(), dd = document.getElementById('sim-ticker-dropdown'), list = document.getElementById('sim-live-list');
            dd.classList.add('show');
            for (const id of ['sim-recent-title', 'sim-recent-list', 'sim-pinned-title', 'sim-pinned-list']) document.getElementById(id).style.display = 'none';
            clearTimeout(timer);
            if (!query) { list.innerHTML = '<div style="padding:10px 12px; font-size:11px; color:#666;">輸入代號以搜尋全球市場...</div>'; return; }
            list.innerHTML = `<div style="padding:10px 12px; font-size:11px; color:#888;"><i class="fa-solid fa-spinner fa-spin"></i> 搜尋 ${escapeHtml(query)}...</div>`;
            timer = setTimeout(async () => {
                try {
                    const res = await fetch(`${myProxy}${encodeURIComponent(`https://query2.finance.yahoo.com/v1/finance/search?q=${query}&quotesCount=6`)}`, { cache: 'no-store' }), json = await res.json();
                    if (inp.value.trim().toUpperCase() !== query) return;
                    list.innerHTML = (json.quotes && json.quotes.length) ? json.quotes.map(q => `<div class="dropdown-item" onclick="selectSimTicker('${escapeHtml(q.symbol)}')"><div><strong style="color:#fff">${escapeHtml(q.symbol)}</strong> <span style="color:#888; font-size:11px">${escapeHtml(q.shortname || '')}</span></div><span style="color:var(--color-acc); font-size:11px">${escapeHtml(q.exchDisp || '')}</span></div>`).join('') : '<div style="padding:10px 12px; font-size:11px; color:#ff4560;">查無符合標的</div>';
                } catch (err) { list.innerHTML = '<div style="padding:10px 12px; font-size:11px; color:#ff4560;">連線異常</div>'; }
            }, 300);
        });
        document.addEventListener('click', (e) => { const w = document.getElementById('sim-ticker-wrapper'); if (w && !w.contains(e.target)) document.getElementById('sim-ticker-dropdown').classList.remove('show'); });
        simSyncMarket(); simRefreshPresetList();
    })();
    (function simInitDefaults() {
        try {
            const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
            const end = new Date(), start = new Date(Date.now() - 20 * 86400e3);
            const e = document.getElementById('sim-end'), st = document.getElementById('sim-start');
            if (e && !e.value) e.value = iso(end); if (st && !st.value) st.value = iso(start);
        } catch (err) {}
    })();
    async function simFetchIntraday(symbol, p1, p2) {
        const url = `${myProxy}${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${p1}&period2=${p2}&interval=5m`)}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('http ' + res.status);
        const j = await res.json(), r = j.chart && j.chart.result ? j.chart.result[0] : null;
        if (!r || !(r.timestamp || []).length) return null;
        return r;
    }
    async function runOpenSimulator() {
        const errEl = document.getElementById('sim-error'), out = document.getElementById('sim-result'), btn = document.getElementById('sim-run-btn');
        const fail = (m) => { errEl.style.display = 'block'; errEl.innerText = m; out.style.display = 'none'; };
        errEl.style.display = 'none';
        let ticker = (document.getElementById('sim-ticker').value || '').trim().toUpperCase();
        const sv = document.getElementById('sim-start').value, ev = document.getElementById('sim-end').value;
        if (!ticker) return fail('請輸入股票代號');
        if (!sv || !ev) return fail('請選擇日期區間');
        const startMs = Date.parse(sv + 'T00:00:00Z'), endMs = Date.parse(ev + 'T00:00:00Z');
        if (endMs < startMs) return fail('結束日期不能早於起始日期');
        if (Date.now() - startMs > 58 * 86400e3) return fail('5 分鐘 K 線 Yahoo 只提供最近約 60 天，請把起始日期改為 58 天內');
        const offMode = !simIsTW(ticker); // 非台股：以「開盤後經過幾分鐘」計
        const toMin = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
        const readT = (id) => { if (!offMode) { const h = parseInt(document.getElementById(id + '-ch').value, 10), m = parseInt(document.getElementById(id + '-cm').value, 10); return (isNaN(h) || isNaN(m) || h > 23 || m > 59) ? null : h * 60 + m; } const h = parseInt(document.getElementById(id + '-h').value, 10), m = parseInt(document.getElementById(id + '-m').value, 10); return (isNaN(h) && isNaN(m)) ? null : (h || 0) * 60 + (m || 0); };
        const nDecide = Math.max(0, Math.min(30, parseInt(document.getElementById('sim-nbars').value, 10) || 0));
        const hold = document.getElementById('sim-mode').value === 'holding', nShares = hold ? (parseFloat(document.getElementById('sim-shares').value) || 0) : 0;
        const cfg = {};
        for (const side of ['up', 'down']) {
            cfg[side] = { on: document.getElementById(`sim-${side}-on`).checked, buy: readT(`sim-${side}-buy`), sell: readT(`sim-${side}-sell`) };
            if (cfg[side].on) {
                if (cfg[side].buy === null || cfg[side].sell === null) return fail('請設定完整的買進與賣出時間');
                if (cfg[side].sell <= cfg[side].buy) return fail(`「${side === 'up' ? '開盤漲' : '開盤跌'}」的${hold ? '買回' : '賣出'}時間必須晚於${hold ? '賣出' : '買進'}時間`);
            }
        }
        const rangeOf = (id) => {
            const th = parseFloat(document.getElementById(`sim-${id}-th`).value), toRaw = (document.getElementById(`sim-${id}-to`).value || '').trim(), to = toRaw === '' ? null : parseFloat(toRaw);
            return { th, to, dir: document.getElementById(`sim-${id}-dir`).value, label: to === null ? `≥${th}%` : `${th}~${to}%` };
        };
        const rangeErr = (r, what) => !(r.th >= 0) ? `${what}的下限（%）請填入有效數字` : (r.to !== null && !(r.to > r.th)) ? `${what}的上限必須大於下限` : null;
        const tiers = [];
        for (const id of simTierIds) {
            const r = rangeOf(id), e = rangeErr(r, '幅度規則'); if (e) return fail(e);
            const t = { ...r, on: document.getElementById(`sim-${id}-on`).checked, buy: readT(`sim-${id}-buy`), sell: readT(`sim-${id}-sell`) };
            if (t.on) {
                if (t.buy === null || t.sell === null) return fail(`幅度規則「${t.label}」請設定完整的買賣時間`);
                if (t.sell <= t.buy) return fail(`幅度規則「${t.label}」的${hold ? '買回' : '賣出'}時間必須晚於${hold ? '賣出' : '買進'}時間`);
            }
            tiers.push(t);
        }
        const blacklist = [];
        for (const id of simBlIds) { const r = rangeOf(id), e = rangeErr(r, '黑名單'); if (e) return fail(e); blacklist.push(r); }
        let blSkipped = 0;
        tiers.sort((a, b) => (b.th - a.th) || ((a.to ?? Infinity) - (b.to ?? Infinity))); // 下限高者優先；同下限則區間較窄者優先
        if (!cfg.up.on && !cfg.down.on && !tiers.some(t => t.on)) return fail('至少要啟用一組規則進行交易');
        const feeOn = document.getElementById('sim-fee-on').checked;
        btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 讀取歷史資料中...';
        try {
            const p1 = Math.floor(startMs / 1000) - 8 * 86400, p2 = Math.floor(endMs / 1000) + 2 * 86400; // 往前多抓幾天以取得第一天的昨收
            const cands = /^\d{4,6}[A-Z]?$/.test(ticker) ? [ticker + '.TW', ticker + '.TWO'] : [ticker];
            let r = null;
            for (const c of cands) { try { r = await simFetchIntraday(c, p1, p2); } catch (e) {} if (r) { ticker = c; break; } }
            if (!r) throw new Error('查無此代號的 5 分鐘資料（可能代號有誤，或該區間沒有交易）');
            const off = (r.meta && r.meta.gmtoffset) || 0, q = r.indicators.quote[0] || {};
            const days = new Map();
            r.timestamp.forEach((t, i) => {
                if (q.open[i] == null || q.close[i] == null) return;
                const d = new Date((t + off) * 1000), key = d.toISOString().slice(0, 10);
                if (!days.has(key)) days.set(key, []);
                days.get(key).push({ m: d.getUTCHours() * 60 + d.getUTCMinutes(), o: q.open[i], c: q.close[i] });
            });
            const keys = [...days.keys()].sort();
            const trades = []; let baseFirst = null, baseLast = null;
            for (let i = 1; i < keys.length; i++) {
                const key = keys[i];
                if (Date.parse(key + 'T00:00:00Z') < startMs || Date.parse(key + 'T00:00:00Z') > endMs) continue;
                const bars = days.get(key).sort((a, b) => a.m - b.m), prevBars = days.get(keys[i - 1]);
                const prevClose = prevBars[prevBars.length - 1].c, open = nDecide > 0 ? bars[Math.min(nDecide, bars.length) - 1].c : bars[0].o; // 判定價：前 N 根的收盤價（0＝開盤價）
                if (baseFirst === null && prevClose > 0) baseFirst = prevClose; baseLast = bars[bars.length - 1].c;
                if (!(prevClose > 0) || open === prevClose) continue;
                const side = open > prevClose ? 'up' : 'down', gapAbs = Math.abs(open / prevClose - 1) * 100;
                const inRange = (r) => gapAbs >= r.th && (r.to === null || gapAbs < r.to) && (r.dir === 'both' || r.dir === side);
                if (blacklist.some(inRange)) { blSkipped++; continue; } // 黑名單：一律空手
                const hit = tiers.find(inRange);
                const c = hit || cfg[side], ruleLabel = hit ? hit.label : '基本';
                if (!c.on) continue;
                const t0 = offMode ? bars[0].m : 0; // 開盤後模式：以當天第一根 K 棒為 0
                const bi = bars.findIndex((b, k) => k >= nDecide && b.m - t0 >= c.buy); // k>=nDecide：判定完成後才能進場
                if (bi < 0) continue;
                let si = bars.findIndex((b, k) => k > bi && b.m - t0 >= c.sell);
                const buyP = bars[bi].o, sellP = si >= 0 ? bars[si].o : bars[bars.length - 1].c;
                if (si < 0 && bars.length - 1 <= bi) continue;
                // 一般模式：buyP 買、sellP 賣；持股模式：buyP 欄位＝先賣出價、sellP 欄位＝買回價
                let ret, amt = null;
                if (!hold) {
                    ret = sellP / buyP - 1;
                    if (feeOn) { const N = 1000, bc = computeTradeCosts(ticker, buyP * N, N, 'BUY'), sc = computeTradeCosts(ticker, sellP * N, N, 'SELL'); ret = (sellP * N - sc.fee - sc.tax) / (buyP * N + bc.fee + (bc.tax || 0)) - 1; }
                } else {
                    ret = buyP / sellP - 1; // 賣出 buyP、買回 sellP：同樣資金可多（少）買回的股數比例
                    if (feeOn) { const N = 1000, sc = computeTradeCosts(ticker, buyP * N, N, 'SELL'), bc = computeTradeCosts(ticker, sellP * N, N, 'BUY'); ret = (buyP * N - sc.fee - sc.tax) / (sellP * N + bc.fee + (bc.tax || 0)) - 1; }
                    if (nShares > 0) { let g = nShares * (buyP - sellP); if (feeOn) { const sc = computeTradeCosts(ticker, buyP * nShares, nShares, 'SELL'), bc = computeTradeCosts(ticker, sellP * nShares, nShares, 'BUY'); g -= sc.fee + sc.tax + bc.fee + (bc.tax || 0); } amt = g; }
                }
                trades.push({ key, side, gap: open / prevClose - 1, buyP, sellP, ret, amt, exitLate: si < 0, rule: ruleLabel });
            }
            if (!trades.length) throw new Error('這段期間沒有符合條件的交易日（可能全是平盤開、被設定排除，或買進時間超過收盤）');
            renderOpenSimulator(ticker, trades, cfg, feeOn, { hold, nShares, nDecide, blSkipped, holdRet: (baseFirst && baseLast) ? baseLast / baseFirst - 1 : null });
        } catch (e) { fail(e.message || '模擬失敗'); }
        finally { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-play"></i> 開始模擬'; }
    }
    function renderOpenSimulator(ticker, trades, cfg, feeOn, mo) {
        mo = mo || {};
        const out = document.getElementById('sim-result');
        const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(2) + '%', col = (x) => x >= 0 ? 'var(--color-up)' : 'var(--color-down)';
        const stat = (arr) => { if (!arr.length) return null; const w = arr.filter(t => t.ret > 0).length; return { n: arr.length, win: w / arr.length, avg: arr.reduce((a, t) => a + t.ret, 0) / arr.length, cum: arr.reduce((a, t) => a * (1 + t.ret), 1) - 1 }; };
        const ruleNames = [...new Set(trades.map(t => t.rule))];
        const all = stat(trades), up = stat(trades.filter(t => t.side === 'up')), dn = stat(trades.filter(t => t.side === 'down'));
        let cum = 1; const labels = [], line = [];
        trades.forEach(t => { cum *= 1 + t.ret; labels.push(t.key.slice(5)); line.push((cum - 1) * 100); });
        const totAmt = trades.reduce((a, t) => a + (t.amt || 0), 0);
        const best = trades.reduce((a, t) => t.ret > a.ret ? t : a), worst = trades.reduce((a, t) => t.ret < a.ret ? t : a);
        const card = (t, v, c) => `<div style="background:rgba(255,255,255,0.04); box-sizing:border-box; border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:8px 10px;"><div style="font-size:10px; color:#888;">${t}</div><div style="font-family:monospace; font-weight:bold; font-size:14px; overflow-wrap:anywhere; ${c ? 'color:' + c : ''}">${v}</div></div>`;
        const sideRow = (n, s, c) => s ? `<div style="display:flex; justify-content:space-between; font-size:11.5px; padding:4px 0;"><span style="color:${c}">${n}</span><span style="font-family:monospace; color:#ccc;">${s.n} 天・勝率 ${(s.win * 100).toFixed(0)}%・平均 ${pct(s.avg)}・累計 ${pct(s.cum)}</span></div>` : '';
        const esc = (x) => escapeHtml(String(x));
        out.innerHTML = `
            <div style="font-size:12px; color:#aaa;">${esc(ticker)}（${mo.hold ? '持股・先賣後買回' : '當沖・先買後賣'}）　共交易 <b style="color:#fff;">${all.n}</b> 天${mo.blSkipped ? `（黑名單排除 ${mo.blSkipped} 天）` : ''}${feeOn ? '（已扣手續費與稅）' : '（未扣成本）'}</div>
            <div class="sim-stats">
                ${card('累計報酬（複利）', pct(all.cum), col(all.cum))}${card('平均單日損益', pct(all.avg), col(all.avg))}${card('勝率', (all.win * 100).toFixed(1) + '%')}
                ${card('最佳單日', pct(best.ret) + ' ' + best.key.slice(5), col(best.ret))}${card('最差單日', pct(worst.ret) + ' ' + worst.key.slice(5), col(worst.ret))}
                ${mo.hold && mo.holdRet !== null ? card('期間純持有', pct(mo.holdRet), col(mo.holdRet)) + card('高賣低買後（等值）', pct((1 + mo.holdRet) * (1 + all.cum) - 1), col((1 + mo.holdRet) * (1 + all.cum) - 1)) : ''}
                ${mo.hold && mo.nShares > 0 ? card('同股數價差損益合計', (totAmt >= 0 ? '+' : '') + Math.round(totAmt).toLocaleString(), col(totAmt)) : ''}
            </div>
            <div>${sideRow('開盤漲', up, 'var(--color-up)')}${sideRow('開盤跌', dn, 'var(--color-down)')}${ruleNames.length > 1 ? '<div style="border-top:1px solid rgba(255,255,255,0.08); margin-top:4px; padding-top:4px;">' + ruleNames.map(n => sideRow('規則 ' + n, stat(trades.filter(t => t.rule === n)), '#ccc')).join('') + '</div>' : ''}</div>
            <div style="height:200px; position:relative;"><canvas id="simChartCanvas"></canvas></div>
            <div style="max-height:280px; overflow:auto; max-width:100%; -webkit-overflow-scrolling:touch; border:1px solid rgba(255,255,255,0.08); border-radius:8px;">
                <table style="width:100%; border-collapse:collapse; font-size:11.5px; font-family:monospace;">
                    <thead><tr style="color:#888; text-align:right; position:sticky; top:0; background:#14161c;"><th style="text-align:left; padding:6px 8px;">日期</th><th>${mo.nDecide > 0 ? '判定漲跌' : '開盤vs昨收'}</th>${ruleNames.length > 1 ? '<th>規則</th>' : ''}<th>${mo.hold ? '賣出價' : '買價'}</th><th>${mo.hold ? '買回價' : '賣價'}</th><th style="padding-right:8px;">損益</th></tr></thead>
                    <tbody>${trades.map(t => `<tr style="text-align:right; border-top:1px solid rgba(255,255,255,0.05);"><td style="text-align:left; padding:5px 8px;">${t.key}</td><td style="color:${col(t.gap)}">${pct(t.gap)}</td>${ruleNames.length > 1 ? `<td style="color:#888;">${esc(t.rule)}</td>` : ''}<td>${t.buyP.toFixed(2)}</td><td>${t.sellP.toFixed(2)}${t.exitLate ? '*' : ''}</td><td style="padding-right:8px; color:${col(t.ret)}">${pct(t.ret)}${mo.hold && t.amt !== null ? '<br><span style="font-size:10px;">' + (t.amt >= 0 ? '+' : '') + Math.round(t.amt).toLocaleString() + '</span>' : ''}</td></tr>`).join('')}</tbody>
                </table>
            </div>
            <div style="font-size:10px; color:#666; line-height:1.5;">${mo.hold ? '持股模式的損益％＝同樣一筆錢賣出再買回後，持股數量多（少）了幾％；累計為每天複利。需實際持有庫存；台股若設 T+N 交割，賣出款項未入帳前買回會受購買力限制，這裡未模擬。' : '累計報酬假設每天以全部資金進出、損益滾入下一天。'}*代表第二個時間超過最後一根 K 棒，改以收盤價成交。歷史回測不代表未來績效，也未計滑價與流動性。</div>`;
        out.style.display = 'flex';
        if (simChart) { simChart.destroy(); simChart = null; }
        const up_ = getComputedStyle(document.documentElement).getPropertyValue('--color-up').trim() || '#00ffaa';
        simChart = new Chart(document.getElementById('simChartCanvas').getContext('2d'), { type: 'line',
            data: { labels, datasets: [{ label: '累計報酬 %', data: line, borderColor: up_, backgroundColor: up_ + '22', fill: true, borderWidth: 2, pointRadius: 2, tension: 0.15 }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` 累計 ${c.parsed.y.toFixed(2)}%` } } },
                scales: { x: { ticks: { color: '#777', maxTicksLimit: 8 }, grid: { display: false } }, y: { ticks: { color: '#777', callback: (v) => v + '%' }, grid: { color: 'rgba(255,255,255,0.06)' } } } } });
    }
    window.runOpenSimulator = runOpenSimulator;
